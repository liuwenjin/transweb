<template data-edit-id="1">
  <div class="simple-query" v-loading="loading" data-edit-id="2">
    <!-- 背景渐变点缀 -->
    <div class="ambient-glow" data-edit-id="111"></div>

    <!-- Hero 标题区域（不改变文案，展示「白与空」留白风格） -->
    <div class="hero-section" data-edit-id="112">
      <h1 class="hero-title" data-edit-id="113">
        {{ title || "历史记录查询" }}
      </h1>
    </div>

    <!-- 控制栏 / 头部栏 -->
    <div class="header-bar" data-edit-id="3">
      <!-- 查询栏 -->
      <div class="query-bar" data-edit-id="8">
        <div class="query-right" data-edit-id="12">
          <span class="sort-label" data-edit-id="13">排序:</span>
          <el-select style="width: 110px" v-model="query.sortField" placeholder="排序字段" size="small" data-edit-id="14">
            <el-option label="值" value="value" data-edit-id="15" />
            <el-option label="时间" value="_time" data-edit-id="16" />
          </el-select>
          <el-select style="width: 110px; margin-left: 8px" v-model="query.sortOrder" placeholder="顺序" size="small" data-edit-id="17">
            <el-option label="降序" value="-1" data-edit-id="18" />
            <el-option label="升序" value="1" data-edit-id="19" />
          </el-select>
        </div>
      </div>
      <!-- 视图切换按钮 -->
      <el-button-group class="view-toggle" data-edit-id="5">
        <el-button :type="isCardView ? 'primary' : ''" size="small" @click="isCardView = true" data-edit-id="6">
          <el-icon data-edit-id="47">
            <grid data-edit-id="48" />
          </el-icon>卡片
        </el-button>
        <el-button :type="!isCardView ? 'primary' : ''" size="small" @click="isCardView = false" data-edit-id="7">
          <el-icon data-edit-id="49">
            <list data-edit-id="50" />
          </el-icon>表格
        </el-button>
      </el-button-group>
    </div>

    <!-- 表格视图 -->
    <!-- 首次只挂载当前视图，避免隐藏的表格也创建 10 行 DOM；切到表格时再挂载。 -->
    <el-table v-if="!isCardView" :data="result.data" class="data-table" data-edit-id="20">
      <el-table-column v-for="d in headers" :key="d.prop" :prop="d.prop" :label="d.label" :width="d.width || 80" :formatter="formatCell" class-name="no-wrap-column" data-edit-id="21" />
      <el-table-column fixed="right" label="操作" width="200" data-edit-id="109">
        <template #default="scope">
          <el-button link type="primary" size="small" @click.prevent="viewAgentResult(scope.row)">
            查看
          </el-button>
          <el-dropdown trigger="click" @command="(cmd) => handleItemCommand(cmd, scope.row)" style="margin-left: 8px; vertical-align: middle;">
            <el-button link type="primary" size="small">
              操作
              <el-icon class="el-icon--right">
                <arrow-down />
              </el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="toolRecords">工具调用记录</el-dropdown-item>
                <el-dropdown-item command="delete">删除</el-dropdown-item>
                <el-dropdown-item command="copyLink">复制链接</el-dropdown-item>
                <el-dropdown-item command="copyResult">复制aigc结果</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>

    <!-- 卡片列表视图 -->
    <div v-show="isCardView" class="card-list" data-edit-id="22">
      <el-row :gutter="20" data-edit-id="23">
        <el-col v-for="(item, index) in result.data" :key="index" :xs="24" :sm="12" :md="12" :lg="8" class="card-col" data-edit-id="24">
          <el-card class="data-card" shadow="never" data-edit-id="25">
            <!-- 卡片头部 -->
            <div class="card-header" data-edit-id="26">
              <div class="header-left" data-edit-id="27">
                <span class="agent-tag" data-edit-id="28">{{ item.version }}@{{ item._time }}</span>
              </div>

              <span class="share-switch-wrap">
                共享:
                <el-switch @change="handleChange(item)" size="small" v-model="item.isShare"></el-switch>
              </span>
            </div>

            <!-- 卡片内容 -->
            <div class="card-body" data-edit-id="31">
              <div class="info-row result-row" data-edit-id="38">
                <div class="result-content" :title="item.resultPreview" data-edit-id="40">
                  {{ item.resultPreview || "-" }}
                </div>
              </div>

              <div class="tw-w-full card-footer-meta" style="font-size: 12px" data-edit-id="41">
                <span class="time-value" data-edit-id="43">积分消费：{{ item.pointsCost || 0 }}</span>

                <div class="header-actions">
                  <el-button size="small" class="action-btn" @click="viewAgentResult(item)" data-edit-id="88">{{ "查看" }}</el-button>
                  <el-dropdown trigger="click" @command="(cmd) => handleItemCommand(cmd, item)">
                    <el-button size="small" class="action-btn">
                      操作
                      <el-icon class="el-icon--right">
                        <arrow-down />
                      </el-icon>
                    </el-button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item command="toolRecords">工具调用记录</el-dropdown-item>
                        <el-dropdown-item command="delete">删除</el-dropdown-item>
                        <el-dropdown-item command="copyLink">复制链接</el-dropdown-item>
                        <el-dropdown-item command="copyResult">复制aigc结果</el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>

      <!-- 空状态 -->
      <el-empty v-if="result.data.length === 0" description="暂无数据" class="custom-empty" data-edit-id="44" />
    </div>

    <!-- 分页 -->
    <div class="pager" data-edit-id="45" v-if="result.data.length !== 0">
      <el-pagination background layout="total, prev, pager, next, jumper" :page-size="query.pageSize" :total="result.total" :current-page.sync="query.pageNo" @current-change="runQuery" data-edit-id="46" />
    </div>

    <!-- 工具调用记录：按当前作品记录 id 查询挂在它下面的工具调用 -->
    <el-dialog v-model="toolDialog.visible" title="工具调用记录" width="min(960px, 92vw)">
      <div class="tool-dialog-meta" v-if="toolDialog.parent">
        <span class="tool-dialog-label">所属作品：</span>
        <span class="tool-dialog-value">{{ toolDialog.parent._id }}</span>
        <span class="tool-dialog-label tool-dialog-gap">生成时间：</span>
        <span class="tool-dialog-value">{{ toolDialog.parent._time }}</span>
      </div>
      <div class="tool-dialog-fallback" v-if="toolDialog.fallback">
        未精确匹配到当前版本的生成记录，以下为同一文档最近的工具调用。
      </div>
      <el-table :data="toolDialog.data" v-loading="toolDialog.loading" class="data-table tool-record-table" size="small">
        <el-table-column prop="tool" label="工具" width="130" show-overflow-tooltip />
        <el-table-column prop="platform" label="平台" width="100" show-overflow-tooltip />
        <el-table-column prop="model" label="模型" width="160" show-overflow-tooltip />
        <el-table-column prop="pointsCost" label="积分" width="70" />
        <el-table-column prop="result" label="调用结果" min-width="260" show-overflow-tooltip />
        <el-table-column prop="_time" label="调用时间" width="180" />
      </el-table>
      <div class="tool-dialog-empty" v-if="!toolDialog.loading && toolDialog.data.length === 0">
        这条作品记录下暂无工具调用记录（旧记录可能未关联生成记录）
      </div>
      <div class="pager tool-dialog-pager" v-if="toolDialog.total > toolDialog.pageSize">
        <el-pagination background layout="total, prev, pager, next" :page-size="toolDialog.pageSize" :total="toolDialog.total" :current-page.sync="toolDialog.pageNo" @current-change="handleToolPageChange" />
      </div>
      <template #footer>
        <el-button @click="toolDialog.visible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script>
  export default {
    "name": "SimpleMongoQueryComponent",
    "data": function() {
      return {
        API_PATH: webCpu.documentPrefix + "/user/mongoQuery",
        loading: false,
        title: "历史记录查询",
        table: "questionData",
        isCardView: true,
        headers: [{
            prop: "pointsCost",
            label: "积分",
            width: 80,
          },
          {
            prop: "result",
            label: "生成结果",
            width: "auto",
          },
          {
            prop: "version",
            label: "版本标识",
            width: 100,
          },
          {
            prop: "_time",
            label: "生成时间",
            width: 160,
          },
        ],
        content: {
          isSolo: true,
        },
        adapter: null,
        query: {
          "documentId": "cd9749a782b310cab9a073c8c4a19f3a",
          pageNo: 1,
          pageSize: 10,
          sortField: "_time",
          sortOrder: "-1"
        },
        result: {
          total: 0,
          data: [],
        },
        // 工具调用记录弹窗（按作品记录 id 查询）
        toolDialog: {
          visible: false,
          loading: false,
          parent: null,
          data: [],
          total: 0,
          pageNo: 1,
          pageSize: 10,
          fallback: false,
        },
        defaultTemplate: "-",
        introduce: "undefined",
        icon: "未定义"
      };
    },
    "watch": {
      "query.sortField": function(val, oldVal) {
        this.query.sortField = val;
        this.runQuery();
      },
      "query.sortOrder": function(val, oldVal) {
        this.query.sortOrder = val;
        this.runQuery();
      }
    },
    "mounted": function() {
      this.adapter = webCpu.initAdapter({
        mongoQuery: {
          url: this.API_PATH,
          method: "get",
        },
        toolRecords: {
          url: webCpu.documentPrefix + "/deepseekTool/toolRecords",
          method: "get",
        },
        setDocumentAttribute: {
          url: "/user/setDocumentStatus",
          method: "post",
          dataType: "json",
        },
        deleteQuestionData: {
          url: "/user/deleteQuestionData",
          method: "post",
          dataType: "json",
        },
      });
      // hover 预取的数据可以直接先渲染，随后静默刷新；未预取时保持原有加载流程。
      const preload = window.__aigcHistoryPreload;
      const documentId = String(this.query.documentId || "");
      if (
        preload &&
        Date.now() - preload.time < 15000 &&
        String(preload.documentId || "") === documentId &&
        (!preload.folderName || preload.folderName === (localStorage.folderName || ""))
      ) {
        window.__aigcHistoryPreload = null;
        this.applyQueryResult(preload.data);
        this.runQuery(null, true);
        return;
      }
      this.runQuery();
    },
    "methods": {
      "runQuery": async function(v, silent) {
        // 快速翻页 / 排序时只采用最后一次请求的结果，避免旧响应覆盖新列表。
        const seq = (this._querySeq = (this._querySeq || 0) + 1);
        if (!silent) this.loading = true;
        try {
          let condition = {};
          if (this.query.folderName) condition.folderName = this.query.folderName;
          if (this.query.apiName) condition.apiName = this.query.apiName;

          let id = WebTool.urlQuery(location.href, "id");
          if (id) condition.documentId = id;
          if (this.content && this.content.isSolo)
            condition.documentId = this.query.documentId;

          let sort = {};
          this.query.sortField = this.query.sortField || "_time";
          this.query.sortOrder = this.query.sortOrder || "-1";
          if (this.query.sortField) {
            sort = {
              [this.query.sortField]: Number(this.query.sortOrder),
            };
          }

          if (this.query.admin) condition.admin = this.query.admin;
          // 默认只查作品记录；工具调用记录通过「操作 → 工具调用记录」单独查询。
          if (!condition.recordType) condition.recordType = { $ne: "toolCall" };
          if (!condition.type) condition.type = { $ne: "aigcTool" };
          if (!condition.documentId) delete condition.documentId;

          this.query.pageNo = Number(v) || this.query.pageNo || 1;
          this.query.pageSize = Number(this.query.pageSize) || 10;
          const params = {
            table: this.table,
            // result 只用于兼容旧服务端；新服务端会按 preview=1 截断为 resultPreview。
            fields: this.headers
              .map((item) => item.prop)
              .concat([
                "result",
                "resultPreview",
                "documentId",
                "recordId",
                "baseId",
                "versionId",
                "isShare",
                "type",
              ])
              .join(","),
            condition: JSON.stringify(condition),
            sort: JSON.stringify(sort),
            pageNo: String(this.query.pageNo),
            pageSize: String(this.query.pageSize),
            preview: "1",
            previewLength: "240",
          };

          this.adapter.mongoQuery(params, (data) => {
            if (seq !== this._querySeq) return;
            if (data.ret === 0) {
              this.applyQueryResult(data);
            } else if (!silent) {
              this.$message.error(data.message || "查询失败");
            }
            this.loading = false;
          });
        } catch (err) {
          console.error(err);
          if (seq === this._querySeq) {
            if (!silent) this.$message.error("请求异常");
            this.loading = false;
          }
        }
      },
      "applyQueryResult": function(data) {
        data.data = (data.data || []).map((item) => {
          item._time = new Date(item.time || item._time).toLocaleString();
          item.versionId = item.versionId || "";
          item.isShare = item.isShare === "true";
          item.pointsCost = item.pointsCost || 0;
          item.version = item.versionId.slice(0, 5);
          // 服务端预览优先；旧服务端返回完整 result 时在客户端补一份预览。
          item.resultPreview = item.resultPreview || this.makePreview(item.result);
          item.hasFullResult = item.result !== undefined && item.result !== null;
          return item;
        });
        this.result = data;
      },
      "makePreview": function(value, length) {
        const max = Number(length) || 240;
        if (value === undefined || value === null) return "";
        let text = "";
        if (typeof value === "string") {
          text = value;
        } else {
          try {
            text = JSON.stringify(value) || String(value);
          } catch (e) {
            text = String(value);
          }
        }
        return text.length > max ? text.slice(0, max) + "…" : text;
      },
      "formatCell": function(row, column, cellValue) {
        if (column && column.property === "result") {
          return row.resultPreview || this.makePreview(row.result);
        }
        return cellValue;
      },
      // 列表只带摘要；复制 / 查看工具记录时再按 _id 取完整 result，
      // 并用 waiters 合并同一行的并发请求，避免重复网络请求。
      "withFullResult": function(item, callback) {
        callback = typeof callback === "function" ? callback : function() {};
        if (!item) {
          callback("");
          return;
        }
        if (item.result !== undefined && item.result !== null) {
          callback(item.result);
          return;
        }
        if (item._fullResultWaiters) {
          item._fullResultWaiters.push(callback);
          return;
        }
        item._fullResultWaiters = [callback];
        if (!item._id || !this.adapter) {
          item._fullResultWaiters = null;
          callback("");
          return;
        }
        const finish = () => {
          const waiters = item._fullResultWaiters || [];
          item._fullResultWaiters = null;
          waiters.forEach((fn) => {
            try {
              fn(item.result !== undefined && item.result !== null ? item.result : "");
            } catch (e) {
              console.error(e);
            }
          });
        };
        this.adapter.mongoQuery(
          {
            table: this.table,
            fields: "_id,result",
            condition: JSON.stringify({ _id: item._id }),
            pageNo: "1",
            pageSize: "1",
          },
          (data) => {
            const row = data && data.ret === 0 && data.data && data.data[0];
            if (row && Object.prototype.hasOwnProperty.call(row, "result")) {
              item.result = row.result;
              item.hasFullResult = true;
            }
            finish();
          }
        );
      },
      "getResult": function(item) {
        this.withFullResult(item, (result) => {
          WebTool.copyString(result || "");
          this.$message("该生成结果已复制到剪贴板");
        });
      },
      "copyLink": function(item) {
        let url = `https://transweb.cn/skill.html?id=${item.documentId}&dataId=${item._id}&dataView=true&solo=true`;
        WebTool.copyString(url);
        this.$message("文档链接已复制");
      },
      "copyResult": function(item) {
        this.withFullResult(item, (result) => {
          if (!result) {
            this.$message.warning("获取完整结果失败，请稍后重试");
            return;
          }
          WebTool.copyString(result);
          this.$message("aigc结果已复制到剪贴板");
        });
      },
      "handleItemCommand": function(command, item) {
        if (command === "toolRecords") {
          this.openToolRecords(item);
        } else if (command === "delete") {
          this.deleteItem(item);
        } else if (command === "copyLink") {
          this.copyLink(item);
        } else if (command === "copyResult") {
          this.copyResult(item);
        }
      },
      "deleteItem": function(item) {
        const _self = this;
        this.$confirm("删除后无法恢复，确定删除该条记录吗？", "提示", {
            confirmButtonText: "删除",
            cancelButtonText: "取消",
            type: "warning",
          })
          .then(function() {
            _self.adapter.deleteQuestionData({
                _id: item._id,
                type: "single"
              },
              function(tData) {
                if (tData.ret === 0) {
                  _self.$message({
                    type: "success",
                    message: "删除成功！"
                  });
                  _self.runQuery();
                } else {
                  _self.$message({
                    type: "warning",
                    message: tData.message || "删除失败",
                  });
                }
              }
            );
          })
          .catch(function() {});
      },
      // 作品记录 id：新记录同时写了 recordId（字符串）与 _id（ObjectId）。
      "getToolParentId": function(item) {
        if (!item) return "";
        return String(item.recordId || item._id || "");
      },
      "openToolRecords": function(item) {
        // 旧记录需要按 result 计算 versionId 兼容 hash；预览模式下先补全完整结果。
        this.withFullResult(item, () => {
          this.toolDialog.visible = true;
          this.toolDialog.parent = item;
          this.toolDialog.data = [];
          this.toolDialog.total = 0;
          this.toolDialog.pageNo = 1;
          this.toolDialog.fallback = false;
          this.loadToolRecords();
        });
      },
      "getToolResolveHashes": function(parent) {
        const hashes = [];
        const addHash = (value) => {
          if (value && hashes.indexOf(value) === -1) hashes.push(value);
        };
        addHash(parent.versionId);
        try {
          if (parent.result !== undefined && parent.result !== null) {
            if (typeof parent.result === "object") {
              if (typeof MurmurHash !== "undefined") {
                addHash(MurmurHash.rule(JSON.stringify(parent.result), 31));
              }
            } else {
              if (typeof MurmurHash !== "undefined") {
                addHash(MurmurHash.rule(String(parent.result), 31));
              }
              let json = null;
              try {
                json = WebTool.extractJSON(parent.result);
              } catch (e) {}
              if (json && typeof json === "object" && typeof MurmurHash !== "undefined") {
                addHash(MurmurHash.rule(JSON.stringify(json), 31));
              }
            }
          }
        } catch (e) {}
        return hashes;
      },
      "applyToolRecordData": function(data) {
        data = data || { ret: 1, message: "工具调用记录查询失败" };
        if (data.ret === 0) {
          this.toolDialog.total = data.total || 0;
          this.toolDialog.fallback = !!data.fallback;
          this.toolDialog.data = (data.data || []).map((item) => {
            item._time = new Date(item.time || item._time).toLocaleString();
            item.pointsCost = item.pointsCost || 0;
            item.tool = item.tool || item.label || item.type || "-";
            return item;
          });
        } else {
          this.$message.error(data.message || "工具调用记录查询失败");
        }
        this.toolDialog.loading = false;
      },
      "loadToolRecords": function() {
        const parent = this.toolDialog.parent || {};
        const parentId = this.getToolParentId(parent);
        if (!parentId) {
          this.$message({
            type: "warning",
            message: "缺少作品记录 id，无法查询工具调用记录",
          });
          return;
        }
        this.toolDialog.loading = true;

        // 当前记录自身的 _id 和它携带的 recordId 都作为候选；
        // 旧记录（没有 recordId）才让服务端按 versionId / documentId 解析。
        const recordIds = [String(parent._id || ""), String(parent.recordId || ""), parentId]
          .filter((id, index, arr) => id && arr.indexOf(id) === index);
        const needResolve = !parent.recordId;
        const hashes = needResolve ? this.getToolResolveHashes(parent) : [];

        const params = {
          recordId: parentId,
          recordIds: recordIds.join(","),
          versionId: parent.versionId || "",
          hashes: hashes.join(","),
          documentId: parent.documentId || "",
          resolve: needResolve ? "1" : "0",
          pageNo: String(this.toolDialog.pageNo),
          pageSize: String(this.toolDialog.pageSize),
          fields: "recordType, recordId, tool, toolType, platform, model, pointsCost, result, type, label, _time, documentId",
        };
        this.adapter.toolRecords(params, (data) => {
          this.applyToolRecordData(data || { ret: 1, message: "工具调用记录查询失败" });
        });
      },
      "handleToolPageChange": function(pageNo) {
        this.toolDialog.pageNo = Number(pageNo) || 1;
        this.loadToolRecords();
      },
      "handleChange": function(item) {
        let attr = {
          _id: item._id,
          key: "isShare",
          value: item.isShare,
        };
        this.setDocumentAttribute(attr, (rData) => {
          this.$message({
            type: "success",
            message: "分享标识更新成功！",
          });
        });
      },
      "setDocumentAttribute": function(attr, callback) {
        attr = attr || {};
        attr.table = this.table;
        attr.cKey = "_id";
        attr._id = attr._id || attr.dataId || "";
        let _self = this;
        this.adapter.setDocumentAttribute(attr, function(tData) {
          if (tData.ret === 0) {
            if (typeof callback === "function") callback(tData);
          } else {
            _self.$message({
              type: "warning",
              message: _self.$t("operationFailedTips"),
            });
          }
        });
      },
      "viewAgentResult": function(item) {
        try {
          let url = `${webCpu.documentPrefix}/skill.html?id=${item.documentId}&dataId=${item._id}`;
          window.open(url, "_blank");
        } catch (e) {
          console.log(e);
        }
      },
      "getTypeTagType": function(type) {
        const typeMap = {
          aigcText: "复制文本",
          aigcImage: "下载图片",
          aigcAudio: "下载音频",
        };
        return typeMap[type] || "复制文本";
      }
    }
  };
</script>

<style scoped>
  /* 基础容器 & 极其丰富的顶级留白 */
  .simple-query {
    position: relative;
    max-width: 1200px;
    margin: 20px auto 40px;
    padding: 0 32px;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Helvetica Neue",
      "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    color: #1a1a1e;
    box-sizing: border-box;
  }

  /* 背景柔和渐变点缀 */
  .ambient-glow {
    position: absolute;
    top: -120px;
    left: 50%;
    transform: translateX(-50%);
    width: 1000px;
    height: 400px;
    background: radial-gradient(circle,
        rgba(230, 232, 236, 0.8) 0%,
        rgba(250, 250, 252, 0) 70%);
    pointer-events: none;
    z-index: -1;
  }

  /* Hero 标题排版 */
  .hero-section {
    margin-bottom: 48px;
  }

  .hero-title {
    font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong",
      serif;
    font-size: 24px;
    font-weight: 400;
    letter-spacing: 0.04em;
    line-height: 1.08;
    color: #1a1a1e;
    margin: 0;
    max-width: 800px;
  }

  /* 头部控制栏：玻璃拟态卡片 */
  .header-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    padding: 12px 20px;
    background: #ffffff;
    border: 1px solid #e7e7eb;
    border-radius: 10px;
    box-shadow: 0 2px 8px rgba(20, 20, 30, 0.025);
    transition: all 0.3s cubic-bezier(0.2, 0.7, 0.2, 1);
  }

  .query-bar {
    display: flex;
    align-items: center;
  }

  .query-right {
    display: flex;
    align-items: center;
  }

  .sort-label {
    color: #6E6E73;
    font-size: 14px;
    font-weight: 500;
    margin-right: 12px;
  }

  /* Vue / Element 按钮组微调 */
  .view-toggle .el-button {
    border-radius: 3px !important;
    border: none;
    background: transparent;
    color: #6e6e73;
    font-weight: 500;
    padding: 8px 16px;
    transition: all 0.3s ease;
  }

  .view-toggle .el-button--primary {
    background: #1a1a1e !important;
    color: #fafafc !important;
    border-color: #1a1a1e !important;
    box-shadow: 0 2px 8px rgba(26, 26, 30, 0.12);
  }

  /* 表格样式重构 */
  .data-table {
    margin-top: 16px;
    border-radius: 10px;
    overflow: hidden;
    background: #ffffff;
    border: 1px solid #e7e7eb;
    box-shadow: 0 20px 70px rgba(20, 20, 30, 0.055),
      0 2px 8px rgba(20, 20, 30, 0.025);
  }

  .data-table th.el-table__cell {
    background-color: rgba(250, 250, 252, 0.5);
    color: #6e6e73;
    font-weight: 500;
    font-size: 14px;
    border-bottom: 1px solid #e7e7eb;
  }

  .data-table td.el-table__cell {
    border-bottom: 1px solid #e7e7eb;
    color: #6e6e73;
    font-size: 14px;
  }

  .no-wrap-column .cell {
    white-space: nowrap;
  }

  /* 卡片列表 */
  .card-list {
    margin-top: 16px;
    min-height: 240px;
  }

  .card-col {
    margin-bottom: 24px;
  }

  .data-card {
    height: 100%;
    background: #ffffff !important;
    border: 1px solid #e7e7eb !important;
    border-radius: 12px !important;
    padding: 4px;
    box-shadow: 0 20px 70px rgba(20, 20, 30, 0.055),
      0 2px 8px rgba(20, 20, 30, 0.025) !important;
    transition: all 0.3s cubic-bezier(0.2, 0.7, 0.2, 1) !important;
  }

  .data-card:hover {
    transform: translateY(-2px);
    background: #ffffff !important;
    border-color: #1a1a1e !important;
    box-shadow: 0 24px 80px rgba(20, 20, 30, 0.08),
      0 4px 12px rgba(20, 20, 30, 0.04) !important;
  }

  .data-card .el-card__body {
    padding: 20px;
  }

  /* 卡片头部 */
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
    overflow: hidden;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .agent-tag {
    color: #6e6e73;
    font-size: 12px;
    font-weight: 500;
  }

  .action-btn {
    border-radius: 3px;
    font-weight: 500;
    background: #f3f3f5;
    border: 1px solid #e7e7eb;
    color: #1a1a1e;
    transition: all 0.3s ease;
  }

  .action-btn:hover {
    background: #1a1a1e;
    border-color: #1a1a1e;
    color: #fafafc;
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.12);
  }

  /* 卡片内容 */
  .card-body {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 0px;
  }

  .info-row {
    margin-bottom: 16px;
  }

  .result-content {
    color: #6e6e73;
    font-size: 14px;
    line-height: 1.6;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
    word-break: break-all;
    background: #f3f3f5;
    padding: 5px 10px;
    border-radius: 8px;
    min-height: 72px;
  }

  .card-footer-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 12px;
    border-top: 1px solid #e7e7eb;
    color: #6e6e73;
  }

  .time-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    color: #6E6E73;
  }

  .type-tag {
    color: #1A1A1E !important;
    font-weight: 500;
  }

  .type-tag:hover {
    opacity: 0.8;
  }

  .share-switch-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    color: #a5a5aa;
  }

  /* 分页容器 */
  .pager {
    display: flex;
    justify-content: center;
    margin-top: 56px;
    padding-top: 24px;
  }

  .pager .el-pagination.is-background .el-pager li:not(.disabled).active {
    background-color: #1a1a1e;
    color: #fafafc;
    border-radius: 8px;
  }

  .pager .el-pagination.is-background .el-pager li {
    border-radius: 8px;
    background-color: #ffffff;
    border: 1px solid #e7e7eb;
  }

  /* 自定义空状态 */
  .custom-empty {
    padding: 60px 0;
  }

  /* 响应式调整 */

  /* 头部操作栏：统一垂直中线与间距 */
  .header-bar {
    align-items: center;
    gap: 12px;
  }

  .query-bar,
  .card-header,
  .header-left,
  .header-actions {
    align-items: center;
    gap: 8px;
  }

  .view-toggle {
    display: inline-flex;
    align-items: center;
  }

  @media (max-width: 768px) {
    .simple-query {
      margin: 40px auto;
      padding: 0 16px;
    }

    .hero-title {
      font-size: 40px;
    }

    .header-bar {
      flex-direction: column;
      gap: 12px;
      align-items: stretch;
    }

    .query-right {
      width: 100%;
      justify-content: space-between;
    }
  }

  /* —— 白与空 规范增补 —— */
  ::selection {
    background: #1a1a1e;
    color: #fafafc;
  }

  .simple-query .el-table__body-wrapper::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  .simple-query .el-table__body-wrapper::-webkit-scrollbar-thumb {
    background: #e7e7eb;
    border-radius: 99px;
  }

  .simple-query .el-table__body-wrapper::-webkit-scrollbar-track {
    background: transparent;
  }

  .el-card {
    border-radius: 12px;
  }

  .el-input__wrapper,
  .el-select__wrapper {
    border-radius: 4px;
    box-shadow: 0 0 0 1px #e7e7eb inset;
  }

  .el-input__wrapper:hover,
  .el-select__wrapper:hover {
    box-shadow: 0 0 0 1px #c9c9cf inset;
  }

  .el-input__wrapper.is-focus,
  .el-select__wrapper.is-focused {
    box-shadow: 0 0 0 1px #1a1a1e inset;
  }

  .el-textarea__inner {
    border-radius: 4px;
    border-color: #e7e7eb;
  }

  .el-textarea__inner:hover {
    border-color: #c9c9cf;
  }

  .el-textarea__inner:focus {
    border-color: #1a1a1e;
  }

  .el-button--primary:not(.is-link):not(.is-text) {
    background-color: #1a1a1e;
    border-color: #1a1a1e;
    color: #fafafc;
    border-radius: 3px;
  }

  .el-button--primary:not(.is-link):not(.is-text):hover {
    background-color: #1a1a1e;
    border-color: #1a1a1e;
    color: #fafafc;
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.12);
  }

  .el-button--primary.is-link,
  .el-button--primary.is-text {
    color: #1a1a1e;
  }

  .el-button--primary.is-link:hover,
  .el-button--primary.is-text:hover {
    color: #6e6e73;
  }

  /* 工具调用记录弹窗 */
  .tool-dialog-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 2px 12px;
    font-size: 12px;
    color: #6e6e73;
    border-bottom: 1px solid #e7e7eb;
  }

  .tool-dialog-label {
    color: #a5a5aa;
  }

  .tool-dialog-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
      monospace;
    color: #1a1a1e;
    word-break: break-all;
  }

  .tool-dialog-gap {
    margin-left: 16px;
  }

  .tool-dialog-fallback {
    margin-top: 12px;
    padding: 8px 12px;
    font-size: 12px;
    line-height: 1.5;
    color: #8a6d3b;
    background: #fcf8e3;
    border: 1px solid #faebcc;
    border-radius: 6px;
  }

  .tool-record-table {
    margin-top: 12px;
    box-shadow: none;
  }

  .tool-dialog-empty {
    padding: 28px 0;
    text-align: center;
    font-size: 13px;
    color: #a5a5aa;
  }

  .tool-dialog-pager {
    margin-top: 16px;
    padding-top: 0;
  }
</style>