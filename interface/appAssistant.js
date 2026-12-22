"use strict";

/**
 * /appAssistant/v1/actions
 *
 * Scope checks are action-specific (tools.run, works.revise, ...), so this
 * route does not declare one fixed requiredScope. AppAssistantTool performs
 * authentication, scope checks and the v1 response-envelope handling itself.
 */

const AppAssistantTool = require("../custom/AppAssistantTool.js");

module.exports = {
  "v1/actions": {
    method: "post",
    dbItem: "visualTool",
    callback: function (req, res, dbInfo, db) {
      return AppAssistantTool.handleAction(req, res, dbInfo, db);
    },
  },
};
