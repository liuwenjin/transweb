"use strict";

/**
 * 用户增长统计接口。
 *
 * 结构参考 interface/deepseekTool.js：默认导出一个对象，键名即路由名，
 * RestFulConfig 会自动注册成 /growthStats/<键名>。
 *
 * 端点：
 *   GET /growthStats/overview
 *     start=YYYY-MM-DD        开始日期（默认：结束日期往前 29 天）
 *     end=YYYY-MM-DD          结束日期（默认：Asia/Shanghai 今天）
 *     granularity=day|week|month  聚合粒度（默认 day）
 *     compare=1|0             是否计算上一周期环比（默认 1）
 *
 * 指标口径：
 *   - 注册用户：account 集合；新增按 account.time 分桶
 *   - 工具：pptItem 中 _delete != true 的记录；新增按 ObjectId 创建时间分桶
 *   - 作品：questionData 按版本链（baseId -> versionId）归并后的唯一作品数
 *   - 消耗积分：pointsBill 中 type = "expenses" 的 value 求和
 *   - 购买积分：paymentOrder 中 status = "credited" 的 tokens 求和
 *   - 活跃用户：同一天内产生以下任一行为的 folderName 去重
 *       questionData（AI 生成/作品）、pptItem（工具创建/保存）、
 *       pointsBill(type=expenses)（积分消费）、paymentOrder(status=credited)（购买）
 *     DAU/WAU/MAU 均为“行为活跃”，不含仅登录、仅浏览或仅注册的用户。
 *
 * 设计要点：
 *   - 只读聚合，不写入业务集合；
 *   - 先按「自然日 + 用户」在 MongoDB 中预聚合，再在 Node 中汇总成日/周/月；
 *   - 周按周一到周日，时区固定 Asia/Shanghai；
 *   - 60 秒内存缓存，避免切换筛选时重复全量聚合；
 *   - 仅管理员账号会话可访问，不返回账号、手机号等敏感明细。
 */

let WebTool = require("../custom/WebTool.js");
let AdminGate = require("../custom/AdminGate.js");
const ObjectId = require("mongodb").ObjectId;
const mmh3 = require("murmurhash3js");

const DAY_MS = 24 * 60 * 60 * 1000;
// 固定东八区，与项目当前部署时区一致；不依赖服务器本地时区。
const TZ_OFFSET_MS = 8 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const CACHE_TTL_MS = 60 * 1000;
const CACHE_MAX = 40;
const RATE_LIMIT_PER_MINUTE = 30;
// 作品数需要扫描 versionId/baseId 版本链，单独做一层短缓存。
const WORK_ROOT_CACHE_TTL_MS = 60 * 1000;
// putQuestionData 会把非 32 位的 baseId 哈希；"default" 是“无父版本”的语义，
// 需要在归并时排除，否则大量独立作品会被误并成一个。
const DEFAULT_BASE_HASH = mmh3.x64.hash128("default", 31);

// 持续确认的口径：DAU/WAU/MAU 是“行为活跃”，不是登录活跃。
const ACTIVE_DEFINITION = {
  type: "behavior",
  label: "行为活跃",
  events: [
    "AI 生成/作品",
    "工具保存",
    "积分消费",
    "积分购买"
  ],
  excludes: ["仅登录", "仅浏览", "仅注册"],
  windows: {
    dau: "统计日当天有任一行为，按 folderName 去重",
    wau: "截至统计日的近 7 天滚动窗口，按 folderName 去重",
    mau: "截至统计日的近 30 天滚动窗口，按 folderName 去重"
  }
};

const COLLECTIONS = {
  account: "account",
  tools: "pptItem",
  works: "questionData",
  ledger: "pointsBill",
  orders: "paymentOrder"
};

const cache = new Map();
const inflight = new Map();
const rateBuckets = new Map();
let indexesEnsured = false;
let workRootCache = { at: 0, value: null };
let workRootInflight = null;

function reply(payload, req, res) {
  if (res.headersSent || res.writableEnded) return;
  res.setHeader("Cache-Control", "no-store");
  return WebTool.requestTool.sendData(payload, req, res);
}

function remoteAddress(req) {
  let addr =
    (req.socket && req.socket.remoteAddress) ||
    req.ip ||
    (req.connection && req.connection.remoteAddress) ||
    "";
  addr = String(addr);
  if (addr === "::ffff:127.0.0.1") return "127.0.0.1";
  return addr;
}

function allowed(req) {
  return AdminGate.isAdminSession(req);
}

function rateAllowed(req) {
  const data = (req.session && req.session.data) || {};
  const key = String(data.folderName || remoteAddress(req) || "unknown");
  const now = Date.now();
  let bucket = rateBuckets.get(key);

  if (!bucket || now - bucket.windowStart >= 60 * 1000) {
    bucket = { windowStart: now, count: 1 };
    rateBuckets.set(key, bucket);
  } else {
    bucket.count += 1;
  }

  if (rateBuckets.size > 1000) {
    for (const [k, v] of rateBuckets) {
      if (now - v.windowStart > 60 * 1000) rateBuckets.delete(k);
    }
  }

  return bucket.count <= RATE_LIMIT_PER_MINUTE;
}

function todayIndex() {
  return Math.floor((Date.now() + TZ_OFFSET_MS) / DAY_MS);
}

function dateKey(dayIndex) {
  return new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
}

function parseDateKey(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const index = Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);

  return dateKey(index) === `${match[1]}-${match[2]}-${match[3]}`
    ? index
    : null;
}

function dayStartMs(dayIndex) {
  return dayIndex * DAY_MS - TZ_OFFSET_MS;
}

function dayEndMs(dayIndex) {
  return (dayIndex + 1) * DAY_MS - TZ_OFFSET_MS;
}

function dayIndexExpression(fieldExpression) {
  return {
    $floor: {
      $divide: [{ $add: [fieldExpression, TZ_OFFSET_MS] }, DAY_MS]
    }
  };
}

function parseParams(req) {
  const query = req.query || {};
  const end = query.end ? parseDateKey(query.end) : todayIndex();
  const start = query.start
    ? parseDateKey(query.start)
    : end === null
      ? null
      : end - 29;

  if (start === null || end === null) {
    throw new Error("start / end 必须是合法的 YYYY-MM-DD 日期。");
  }
  if (start > end) {
    throw new Error("start 不能晚于 end。");
  }

  const days = end - start + 1;
  if (days > MAX_RANGE_DAYS) {
    throw new Error(`查询跨度不能超过 ${MAX_RANGE_DAYS} 天。`);
  }

  const rawGranularity = String(query.granularity || "day").toLowerCase();
  const granularity =
    ["day", "week", "month"].indexOf(rawGranularity) !== -1
      ? rawGranularity
      : "day";
  const compare = !(
    query.compare === "0" ||
    query.compare === "false" ||
    query.compare === "no"
  );

  return { start, end, days, granularity, compare };
}

async function ensureIndexes(database) {
  if (indexesEnsured) return;
  indexesEnsured = true;

  // 统计接口按时间 + 用户聚合，优先补建覆盖索引；失败只记录，不影响查询。
  const specs = [
    [COLLECTIONS.account, { time: 1 }],
    [COLLECTIONS.tools, { time: 1 }],
    [COLLECTIONS.tools, { folderName: 1, time: 1 }],
    [COLLECTIONS.works, { _time: 1 }],
    [COLLECTIONS.works, { folderName: 1, _time: 1 }],
    [COLLECTIONS.works, { folderName: 1, documentId: 1, _time: 1 }],
    [COLLECTIONS.ledger, { type: 1, time: 1 }],
    [COLLECTIONS.ledger, { folderName: 1, time: 1 }],
    [COLLECTIONS.orders, { status: 1, creditedAt: 1 }],
    [COLLECTIONS.orders, { folderName: 1, creditedAt: 1 }]
  ];

  await Promise.all(
    specs.map(([name, keys]) =>
      database
        .collection(name)
        .createIndex(keys, { background: true })
        .catch((err) => {
          console.warn(
            `[growthStats] 创建索引 ${name} ${JSON.stringify(keys)} 失败:`,
            err && err.message
          );
        })
    )
  );
}

function aggregate(collection, pipeline) {
  return collection.aggregate(pipeline, { allowDiskUse: true }).toArray();
}

function addCount(map, day, value) {
  const n = Number(value) || 0;
  if (!n) return;
  map.set(day, (map.get(day) || 0) + n);
}

function addUser(map, day, user) {
  if (!user) return;
  const key = String(user);
  if (!key || key === "null" || key === "undefined") return;

  let set = map.get(day);
  if (!set) {
    set = new Set();
    map.set(day, set);
  }
  set.add(key);
}

function mergeSimpleCountRows(map, rows) {
  (rows || []).forEach((row) => {
    const day = Number(row && row._id);
    if (!Number.isFinite(day)) return;
    addCount(map, day, row.value);
  });
}

function mergeCountAndUserRows(countMap, userMap, rows) {
  (rows || []).forEach((row) => {
    const id = (row && row._id) || {};
    const day = Number(id.d);
    if (!Number.isFinite(day)) return;

    addCount(countMap, day, row.value);
    addUser(userMap, day, id.u);
  });
}

function mergeUserDayRows(userMap, rows) {
  (rows || []).forEach((row) => {
    const id = (row && row._id) || {};
    const day = Number(id.d);
    if (!Number.isFinite(day)) return;
    addUser(userMap, day, id.u);
  });
}

function mergeConsumeRows(consumeMap, consumeUserMap, activeMap, rows) {
  (rows || []).forEach((row) => {
    const id = (row && row._id) || {};
    const day = Number(id.d);
    if (!Number.isFinite(day)) return;

    addCount(consumeMap, day, row.value);
    addUser(consumeUserMap, day, id.u);
    addUser(activeMap, day, id.u);
  });
}

function mergePurchaseRows(purchaseMap, purchaseUserMap, activeMap, rows) {
  (rows || []).forEach((row) => {
    const id = (row && row._id) || {};
    const day = Number(id.d);
    if (!Number.isFinite(day)) return;

    const current = purchaseMap.get(day) || {
      tokens: 0,
      amountCents: 0,
      orders: 0
    };
    current.tokens += Number(row.tokens) || 0;
    current.amountCents += Number(row.amount) || 0;
    current.orders += Number(row.orders) || 0;
    purchaseMap.set(day, current);

    addUser(purchaseUserMap, day, id.u);
    addUser(activeMap, day, id.u);
  });
}

function sumCount(map, start, end) {
  let total = 0;
  for (let day = start; day <= end; day += 1) {
    total += Number(map.get(day)) || 0;
  }
  return total;
}

function sumPurchase(map, start, end, field) {
  let total = 0;
  for (let day = start; day <= end; day += 1) {
    const item = map.get(day);
    if (item) total += Number(item[field]) || 0;
  }
  return total;
}

function unionUsers(map, start, end) {
  const set = new Set();
  for (let day = start; day <= end; day += 1) {
    mergeSet(set, map.get(day));
  }
  return set;
}

function unionSize(map, start, end) {
  return unionUsers(map, start, end).size;
}

function mergeSet(target, source) {
  if (!source) return;
  source.forEach((user) => target.add(user));
}

function timestampDayIndex(timestamp) {
  const ms = Number(timestamp);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.floor((ms + TZ_OFFSET_MS) / DAY_MS);
}

// 一个作品可能被多次修改：questionData 里每次修改是一条新版本，
// baseId 指向上一版 versionId。按 (folderName, documentId) 范围内做并查集，
// 把同一版本链上的记录归并为一个组件，组件数就是唯一作品数。
function computeWorkComponents(records) {
  const parent = new Map();
  const versionSet = new Set();

  records.forEach((record) => {
    versionSet.add(record.v);
  });

  function addNode(key) {
    if (!parent.has(key)) parent.set(key, key);
  }

  function find(key) {
    let root = key;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    while (parent.get(key) !== key) {
      const next = parent.get(key);
      parent.set(key, root);
      key = next;
    }
    return root;
  }

  function union(a, b) {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  }

  records.forEach((record) => addNode(record.v));

  records.forEach((record) => {
    const baseId = record.b;
    if (!baseId || baseId === "default" || baseId === DEFAULT_BASE_HASH) return;

    let target = null;
    if (versionSet.has(baseId)) {
      target = baseId;
    } else if (/^[0-9a-f]{32}$/i.test(baseId)) {
      // 父版本已被删除时，同 baseId 的多个子版本仍应归为同一作品。
      target = "base:" + baseId;
    }
    if (!target) return;

    addNode(target);
    union(record.v, target);
  });

  const componentTimes = new Map();
  records.forEach((record) => {
    const root = find(record.v);
    const previous = componentTimes.get(root);
    if (
      previous === undefined ||
      (record.t > 0 && (previous <= 0 || record.t < previous))
    ) {
      componentTimes.set(root, record.t);
    }
  });

  return componentTimes;
}

async function loadWorkRoots(database) {
  const now = Date.now();
  if (
    workRootCache.value &&
    now - workRootCache.at < WORK_ROOT_CACHE_TTL_MS
  ) {
    return workRootCache.value;
  }
  if (workRootInflight) return workRootInflight;

  workRootInflight = (async () => {
    const collection = database.collection(COLLECTIONS.works);
    const cursor = collection.aggregate(
      [
        // 先剔除 result 等大字段，再进行全量排序，避免把作品正文带进排序。
        {
          $project: {
            _id: 1,
            folderName: 1,
            documentId: 1,
            versionId: 1,
            baseId: 1,
            _time: 1,
            time: 1
          }
        },
        // questionData 的 folderName / documentId 由服务端写入，统一为字符串；
        // 这里按原始字段排序，便于同一 (folderName, documentId) 的记录连续处理。
        { $sort: { folderName: 1, documentId: 1, _time: 1 } }
      ],
      { allowDiskUse: true, batchSize: 2000 }
    );

    const daily = new Map();
    let total = 0;
    let currentScope = null;
    let records = [];

    function flushScope() {
      if (!records.length) return;
      const componentTimes = computeWorkComponents(records);
      total += componentTimes.size;
      componentTimes.forEach((timestamp) => {
        const day = timestampDayIndex(timestamp);
        if (day !== null) {
          daily.set(day, (daily.get(day) || 0) + 1);
        }
      });
      records = [];
    }

    try {
      while (await cursor.hasNext()) {
        const doc = await cursor.next();
        const scopeFolder =
          doc.folderName === undefined || doc.folderName === null
            ? ""
            : String(doc.folderName);
        const scopeDocument =
          doc.documentId === undefined || doc.documentId === null
            ? ""
            : String(doc.documentId);
        const scopeKey = scopeFolder + "\u0000" + scopeDocument;

        if (scopeKey !== currentScope) {
          flushScope();
          currentScope = scopeKey;
        }

        let versionId = doc.versionId;
        if (
          versionId === undefined ||
          versionId === null ||
          String(versionId) === ""
        ) {
          versionId = doc._id ? "id:" + String(doc._id) : "";
        } else {
          versionId = String(versionId);
        }
        if (!versionId) continue;

        const baseId =
          doc.baseId === undefined || doc.baseId === null
            ? ""
            : String(doc.baseId);

        let timestamp = Number(doc._time || doc.time || 0);
        if (
          (!Number.isFinite(timestamp) || timestamp <= 0) &&
          doc._id &&
          typeof doc._id.getTimestamp === "function"
        ) {
          timestamp = doc._id.getTimestamp().getTime();
        }

        records.push({
          v: versionId,
          b: baseId,
          t: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0
        });
      }

      flushScope();
    } finally {
      await cursor.close().catch(() => {});
    }

    const value = {
      total,
      daily,
      cachedAt: Date.now()
    };
    workRootCache = { at: Date.now(), value };
    return value;
  })().finally(() => {
    workRootInflight = null;
  });

  return workRootInflight;
}

function roundMoney(cents) {
  return Math.round(Number(cents) || 0) / 100;
}

function pct(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev === 0) return cur === 0 ? 0 : null;
  return Math.round(((cur - prev) / prev) * 10000) / 100;
}

async function queryRangeData(database, queryStart, queryEnd, startIndex) {
  const startMs = dayStartMs(queryStart);
  const endMs = dayEndMs(queryEnd);
  const account = database.collection(COLLECTIONS.account);
  const tools = database.collection(COLLECTIONS.tools);
  const works = database.collection(COLLECTIONS.works);
  const ledger = database.collection(COLLECTIONS.ledger);
  const orders = database.collection(COLLECTIONS.orders);

  // pptItem._id 是 Mongo ObjectId，其时间戳是文档创建时间；time 会在每次保存时被覆盖，
  // 因此“新增工具”必须按 _id 创建时间统计，不能用 time。
  const maxObjectIdSeconds = 0xffffffff;
  const startObjectId = ObjectId.createFromTime(
    Math.min(maxObjectIdSeconds, Math.max(0, Math.floor(startMs / 1000)))
  );
  const endObjectId = ObjectId.createFromTime(
    Math.min(maxObjectIdSeconds, Math.max(0, Math.ceil(endMs / 1000)))
  );

  // questionData 新记录写 _time，历史记录可能只有 time；活动统计两者都匹配。
  const worksTimeMatch = {
    $or: [
      { _time: { $gte: startMs, $lt: endMs } },
      { time: { $gte: startMs, $lt: endMs } }
    ]
  };
  const worksTimeExpression = { $ifNull: ["$_time", "$time"] };

  // 作品数需要把同一版本链上的多次修改归并，单独做全量扫描并缓存。
  const workRootPromise = loadWorkRoots(database);

  const [
    regRows,
    toolCreatedRows,
    toolActiveRows,
    workRows,
    consumeRows,
    purchaseRows,
    workRoot,
    totalUsers,
    totalTools,
    publishedTools,
    usersFromStart
  ] = await Promise.all([
    aggregate(account, [
      { $match: { time: { $gte: startMs, $lt: endMs } } },
      { $group: { _id: dayIndexExpression("$time"), value: { $sum: 1 } } }
    ]),
    aggregate(tools, [
      {
        $match: {
          _delete: { $ne: true },
          _id: { $gte: startObjectId, $lt: endObjectId }
        }
      },
      {
        $group: {
          _id: dayIndexExpression({ $toLong: { $toDate: "$_id" } }),
          value: { $sum: 1 }
        }
      }
    ]),
    aggregate(tools, [
      {
        $match: {
          _delete: { $ne: true },
          time: { $gte: startMs, $lt: endMs }
        }
      },
      {
        $group: {
          _id: {
            d: dayIndexExpression("$time"),
            u: "$folderName"
          }
        }
      }
    ]),
    aggregate(works, [
      { $match: worksTimeMatch },
      {
        $group: {
          _id: {
            d: dayIndexExpression(worksTimeExpression),
            u: "$folderName"
          }
        }
      }
    ]),
    aggregate(ledger, [
      {
        $match: {
          type: "expenses",
          time: { $gte: startMs, $lt: endMs }
        }
      },
      {
        $group: {
          _id: {
            d: dayIndexExpression("$time"),
            u: "$folderName"
          },
          value: { $sum: "$value" }
        }
      }
    ]),
    aggregate(orders, [
      {
        $match: {
          status: "credited",
          creditedAt: { $gte: startMs, $lt: endMs }
        }
      },
      {
        $group: {
          _id: {
            d: dayIndexExpression("$creditedAt"),
            u: "$folderName"
          },
          tokens: { $sum: "$tokens" },
          amount: { $sum: "$price" },
          orders: { $sum: 1 }
        }
      }
    ]),
    workRootPromise,
    account.countDocuments({}).catch(() => 0),
    tools.countDocuments({ _delete: { $ne: true } }).catch(() => 0),
    tools
      .countDocuments({
        _delete: { $ne: true },
        publishStatus: { $in: ["true", "1", 1, true] }
      })
      .catch(() => 0),
    account
      .countDocuments({ time: { $gte: dayStartMs(startIndex) } })
      .catch(() => 0)
  ]);

  const regByDay = new Map();
  const toolByDay = new Map();
  const workByDay = new Map();
  const consumeByDay = new Map();
  const purchaseByDay = new Map();
  const activeByDay = new Map();
  const consumeUsersByDay = new Map();
  const purchaseUsersByDay = new Map();

  mergeSimpleCountRows(regByDay, regRows);
  // 新增工具只按创建时间计数；工具保存活动仍按 time 计入活跃。
  mergeSimpleCountRows(toolByDay, toolCreatedRows);
  mergeUserDayRows(activeByDay, toolActiveRows);
  mergeUserDayRows(activeByDay, workRows);
  mergeConsumeRows(consumeByDay, consumeUsersByDay, activeByDay, consumeRows);
  mergePurchaseRows(
    purchaseByDay,
    purchaseUsersByDay,
    activeByDay,
    purchaseRows
  );

  // 唯一作品数：把同一版本链上的多次修改归并后，按作品创建日期落到日序列。
  (workRoot.daily || new Map()).forEach((count, day) => {
    workByDay.set(day, count);
  });

  return {
    regByDay,
    toolByDay,
    workByDay,
    consumeByDay,
    purchaseByDay,
    activeByDay,
    consumeUsersByDay,
    purchaseUsersByDay,
    totalUsers: Number(totalUsers) || 0,
    totalTools: Number(totalTools) || 0,
    publishedTools: Number(publishedTools) || 0,
    totalWorks: Number(workRoot.total) || 0,
    usersBeforeStart: Math.max(
      0,
      (Number(totalUsers) || 0) - (Number(usersFromStart) || 0)
    )
  };
}

function startOfWeekIndex(dayIndex) {
  // 1970-01-01 是周四；+3 后对 7 取模，得到周一为周首。
  return dayIndex - ((dayIndex + 3) % 7);
}

function monthStartIndex(dayIndex) {
  const key = dateKey(dayIndex);
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  return Math.floor(Date.UTC(year, month - 1, 1) / DAY_MS);
}

function monthEndIndex(dayIndex) {
  const key = dateKey(dayIndex);
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  // Date.UTC(year, month, 0) = 下个月第 0 天 = 本月最后一天
  return Math.floor(Date.UTC(year, month, 0) / DAY_MS);
}

function buildBuckets(start, end, granularity) {
  const buckets = [];
  let cursor = start;

  while (cursor <= end) {
    let bucketStart = cursor;
    let bucketEnd = cursor;
    let key = dateKey(cursor);
    let label = key.slice(5);

    if (granularity === "week") {
      const weekStart = startOfWeekIndex(cursor);
      bucketStart = Math.max(weekStart, start);
      bucketEnd = Math.min(weekStart + 6, end);
      key = dateKey(weekStart);
      label = `${dateKey(bucketStart).slice(5)}~${dateKey(bucketEnd).slice(5)}`;
    } else if (granularity === "month") {
      bucketStart = Math.max(monthStartIndex(cursor), start);
      bucketEnd = Math.min(monthEndIndex(cursor), end);
      key = dateKey(bucketStart).slice(0, 7);
      label = key;
    }

    buckets.push({
      key,
      label,
      start: bucketStart,
      end: bucketEnd
    });
    cursor = bucketEnd + 1;
  }

  return buckets;
}

function buildSeries(data, params) {
  const buckets = buildBuckets(
    params.start,
    params.end,
    params.granularity
  );

  const prefixRegistrations = [0];
  for (let day = params.start; day <= params.end; day += 1) {
    prefixRegistrations.push(
      prefixRegistrations[prefixRegistrations.length - 1] +
        (Number(data.regByDay.get(day)) || 0)
    );
  }

  const series = {
    labels: [],
    points: [],
    registrations: [],
    cumulativeUsers: [],
    activeUsers: [],
    dau: [],
    wau: [],
    mau: [],
    tools: [],
    works: [],
    consumedPoints: [],
    purchasedPoints: [],
    purchaseAmount: [],
    purchaseOrders: []
  };

  buckets.forEach((bucket) => {
    let registrations = 0;
    let tools = 0;
    let works = 0;
    let consumedPoints = 0;
    let purchasedPoints = 0;
    let purchaseAmountCents = 0;
    let purchaseOrders = 0;
    const activeInBucket = new Set();

    for (let day = bucket.start; day <= bucket.end; day += 1) {
      registrations += Number(data.regByDay.get(day)) || 0;
      tools += Number(data.toolByDay.get(day)) || 0;
      works += Number(data.workByDay.get(day)) || 0;
      consumedPoints += Number(data.consumeByDay.get(day)) || 0;

      const purchase = data.purchaseByDay.get(day);
      if (purchase) {
        purchasedPoints += Number(purchase.tokens) || 0;
        purchaseAmountCents += Number(purchase.amountCents) || 0;
        purchaseOrders += Number(purchase.orders) || 0;
      }

      mergeSet(activeInBucket, data.activeByDay.get(day));
    }

    const registrationOffset = bucket.end - params.start + 1;
    const cumulativeUsers =
      data.usersBeforeStart + prefixRegistrations[registrationOffset];

    series.labels.push(bucket.label);
    series.points.push({
      key: bucket.key,
      label: bucket.label,
      start: dateKey(bucket.start),
      end: dateKey(bucket.end)
    });
    series.registrations.push(registrations);
    series.cumulativeUsers.push(cumulativeUsers);
    series.activeUsers.push(activeInBucket.size);
    // 日活取周期末当天；周活/月活取截至周期末的滚动窗口，保证口径固定。
    series.dau.push((data.activeByDay.get(bucket.end) || new Set()).size);
    series.wau.push(unionSize(data.activeByDay, bucket.end - 6, bucket.end));
    series.mau.push(unionSize(data.activeByDay, bucket.end - 29, bucket.end));
    series.tools.push(tools);
    series.works.push(works);
    series.consumedPoints.push(consumedPoints);
    series.purchasedPoints.push(purchasedPoints);
    series.purchaseAmount.push(roundMoney(purchaseAmountCents));
    series.purchaseOrders.push(purchaseOrders);
  });

  return series;
}

function buildSummary(data, params) {
  const newUsers = sumCount(data.regByDay, params.start, params.end);
  const newTools = sumCount(data.toolByDay, params.start, params.end);
  const newWorks = sumCount(data.workByDay, params.start, params.end);
  const consumedPoints = sumCount(
    data.consumeByDay,
    params.start,
    params.end
  );
  const purchasedPoints = sumPurchase(
    data.purchaseByDay,
    params.start,
    params.end,
    "tokens"
  );
  const purchaseAmountCents = sumPurchase(
    data.purchaseByDay,
    params.start,
    params.end,
    "amountCents"
  );
  const purchaseOrders = sumPurchase(
    data.purchaseByDay,
    params.start,
    params.end,
    "orders"
  );

  return {
    totalUsers: data.totalUsers,
    newUsers,
    cumulativeUsers: data.usersBeforeStart + newUsers,
    usersBeforeStart: data.usersBeforeStart,
    dau: (data.activeByDay.get(params.end) || new Set()).size,
    wau: unionSize(data.activeByDay, params.end - 6, params.end),
    mau: unionSize(data.activeByDay, params.end - 29, params.end),
    activeUsers: unionSize(data.activeByDay, params.start, params.end),
    totalTools: data.totalTools,
    newTools,
    publishedTools: data.publishedTools,
    totalWorks: data.totalWorks,
    newWorks,
    consumedPoints,
    consumedUsers: unionSize(
      data.consumeUsersByDay,
      params.start,
      params.end
    ),
    purchasedPoints,
    purchaseAmount: roundMoney(purchaseAmountCents),
    purchaseOrders,
    purchasingUsers: unionSize(
      data.purchaseUsersByDay,
      params.start,
      params.end
    )
  };
}

function buildCompare(data, params, summary) {
  const previousStart = params.start - params.days;
  const previousEnd = params.start - 1;

  const previous = {
    newUsers: sumCount(data.regByDay, previousStart, previousEnd),
    newTools: sumCount(data.toolByDay, previousStart, previousEnd),
    newWorks: sumCount(data.workByDay, previousStart, previousEnd),
    consumedPoints: sumCount(data.consumeByDay, previousStart, previousEnd),
    purchasedPoints: sumPurchase(
      data.purchaseByDay,
      previousStart,
      previousEnd,
      "tokens"
    ),
    purchaseAmount: roundMoney(
      sumPurchase(
        data.purchaseByDay,
        previousStart,
        previousEnd,
        "amountCents"
      )
    ),
    purchaseOrders: sumPurchase(
      data.purchaseByDay,
      previousStart,
      previousEnd,
      "orders"
    ),
    activeUsers: unionSize(
      data.activeByDay,
      previousStart,
      previousEnd
    )
  };

  return {
    range: {
      start: dateKey(previousStart),
      end: dateKey(previousEnd)
    },
    previous,
    newUsers: pct(summary.newUsers, previous.newUsers),
    newTools: pct(summary.newTools, previous.newTools),
    newWorks: pct(summary.newWorks, previous.newWorks),
    consumedPoints: pct(summary.consumedPoints, previous.consumedPoints),
    purchasedPoints: pct(
      summary.purchasedPoints,
      previous.purchasedPoints
    ),
    purchaseAmount: pct(summary.purchaseAmount, previous.purchaseAmount),
    purchaseOrders: pct(summary.purchaseOrders, previous.purchaseOrders),
    activeUsers: pct(summary.activeUsers, previous.activeUsers)
  };
}

async function collectStats(database, params) {
  const startedAt = Date.now();
  const previousStart = params.start - params.days;
  // 活跃用户需要回看 29 天；开启环比时还要覆盖上一周期。
  const activityStart = params.start - 29;
  const queryStart = params.compare
    ? Math.min(activityStart, previousStart)
    : activityStart;

  const raw = await queryRangeData(database, queryStart, params.end, params.start);
  const series = buildSeries(raw, params);
  const summary = buildSummary(raw, params);
  const compare = params.compare ? buildCompare(raw, params, summary) : null;

  return {
    range: {
      start: dateKey(params.start),
      end: dateKey(params.end),
      granularity: params.granularity,
      timezone: "Asia/Shanghai",
      days: params.days
    },
    definitions: {
      active: ACTIVE_DEFINITION,
      works: {
        label: "唯一作品数",
        note: "按 folderName + documentId 的 versionId/baseId 版本链归并，同一作品多次修改只计一次"
      },
      newTools: {
        label: "新增工具",
        note: "按 pptItem ObjectId 的创建时间统计，不使用会被保存覆盖的 time 字段"
      },
      purchase: {
        label: "已入账购买积分",
        note: "仅统计 paymentOrder 中 status = credited 的订单"
      }
    },
    summary,
    compare,
    series,
    meta: {
      generatedAt: Date.now(),
      tookMs: Date.now() - startedAt,
      cached: false
    }
  };
}

function getCache(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function setCache(key, value) {
  if (cache.size >= CACHE_MAX) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value
  });
}

let data = {
  overview: {
    method: "get",
    dbItem: "visualTool",
    callback: async function (req, res, dbInfo, db) {
      if (!allowed(req)) {
        return reply(
          {
            ret: 2,
            message:
              "增长统计仅允许管理员账号访问；请先使用管理员账号登录。"
          },
          req,
          res
        );
      }

      if (!rateAllowed(req)) {
        return reply(
          { ret: 1, message: "统计请求过于频繁，请稍后再试。" },
          req,
          res
        );
      }

      let params;
      try {
        params = parseParams(req);
      } catch (e) {
        return reply(
          { ret: 1, message: (e && e.message) || "统计参数不正确。" },
          req,
          res
        );
      }

      const cacheKey = [
        params.start,
        params.end,
        params.granularity,
        params.compare ? 1 : 0
      ].join("|");
      const cached = getCache(cacheKey);
      if (cached) {
        return reply(
          {
            ret: 0,
            message: "success",
            data: Object.assign({}, cached, {
              meta: Object.assign({}, cached.meta, { cached: true })
            })
          },
          req,
          res
        );
      }

      if (inflight.has(cacheKey)) {
        try {
          const shared = await inflight.get(cacheKey);
          return reply(
            {
              ret: 0,
              message: "success",
              data: Object.assign({}, shared, {
                meta: Object.assign({}, shared.meta, { cached: false })
              })
            },
            req,
            res
          );
        } catch (e) {
          return reply(
            {
              ret: 3,
              message: "统计数据读取失败，请稍后重试。",
              data: { reason: String((e && e.message) || e) }
            },
            req,
            res
          );
        }
      }

      const task = (async () => {
        const databaseName = dbInfo.database || dbInfo.dbName || "visualTool";
        const database = db.db(databaseName);
        // 索引在后台补建，不阻塞首次统计查询。
        ensureIndexes(database).catch((err) => {
          console.warn(
            "[growthStats] 统计索引准备失败:",
            err && err.message
          );
        });
        return collectStats(database, params);
      })();

      inflight.set(cacheKey, task);

      try {
        const result = await task;
        setCache(cacheKey, result);
        return reply(
          { ret: 0, message: "success", data: result },
          req,
          res
        );
      } catch (e) {
        console.error(
          "[growthStats] 统计失败:",
          (e && e.stack) || (e && e.message) || e
        );
        return reply(
          {
            ret: 3,
            message: "统计数据读取失败，请稍后重试。",
            data: { reason: String((e && e.message) || e) }
          },
          req,
          res
        );
      } finally {
        inflight.delete(cacheKey);
      }
    }
  }
};

module.exports = data;
