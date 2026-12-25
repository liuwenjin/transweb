"use strict";

/**
 * /appAssistant/v1/actions
 *
 * Scope checks are action-specific (tools.run, works.revise, ...), so this
 * route does not declare one fixed requiredScope. AppAssistantTool performs
 * authentication, scope checks and the v1 response-envelope handling itself.
 */

const AppAssistantTool = require("../custom/AppAssistantTool.js");
const AppAssistantPublicCatalog = require("../custom/AppAssistantPublicCatalog.js");

module.exports = {
  "v1/actions": {
    method: "post",
    dbItem: "visualTool",
    callback: function (req, res, dbInfo, db) {
      return AppAssistantTool.handleAction(req, res, dbInfo, db);
    },
  },
  // 首页公开目录：只读、无需登录，只返回公开工具与公开作品的展示摘要。
  // 写操作与个人资产仍统一走 v1/actions。
  publicCatalog: {
    method: "get",
    dbItem: "visualTool",
    callback: function (req, res, dbInfo, db) {
      return AppAssistantPublicCatalog.handlePublicCatalog(req, res, dbInfo, db);
    },
  },
};
