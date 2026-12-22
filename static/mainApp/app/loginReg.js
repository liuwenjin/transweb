webCpu.documentPrefix = webCpu.documentPrefix || location.origin;

transweb_loginReg({
  cardName: "loginRegCard",
  className: "ElementVueItem",
  task: {
    data: {
      timerout: 180,
      isValid: {
        numberLogin: [0, 0],
        passwordLogin: [0, 0]
      },
      sendSMS: true,
      count: 0
    },
    agreement: {
      zh: webCpu.documentPrefix + "/assets/agreement.md",
      en: webCpu.documentPrefix + "/assets/agreement_en.md"
    },
    confirmCallback: function (query) {

    },
    startTimer: function (n, elem, callback) {
      if (n === 0) {
        if (typeof (callback) === "function") {
          callback();
        }
      } else {
        $(elem).html(n);
        n = n - 1;
        var _self = this;
        setTimeout(function () {
          _self.startTimer(n, elem, callback);
        }, 1000);
      }
    },
    normalizeAccountValue: function (value) {
      var str = String(value == null ? "" : value).trim();
      // 邮箱统一转小写，手机号保持数字串，保证与 Google 登录 / 邮箱验证码登录
      // 使用同一个 account 键（否则大小写不同会落到两个账号）。
      return str.indexOf("@") !== -1 ? str.toLowerCase() : str;
    },
    inputChecker: {
      mobile: function (v) {
        var ret = {
          result: false,
          message: ""
        };
        var account = String(v == null ? "" : v).trim();
        if (!account) {
          ret.message = webCpu.messages[lang].phoneErrorTips1
        } else if (
          /^1[3-9]\d{9}$/.test(account) ||
          /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(account) ||
          // 历史账号名（如 liuwenjin / transweb）仍允许走验证码框；这类账号
          // 通常没有手机号 / 邮箱，登录时直接填写管理员提供的万能验证码。
          /^[A-Za-z][A-Za-z0-9_.-]{1,63}$/.test(account)
        ) {
          ret.result = true;
        } else {
          ret.message = webCpu.messages[lang].phoneErrorTips
        }
        return ret;
      },
      number: function (v) {
        var ret = {
          result: false,
          message: webCpu.messages[lang].codeErrorTips1
        };
        var code = String(v == null ? "" : v).trim();
        if (!code) {
          ret.message = webCpu.messages[lang].codeErrorTips
        } else if (
          /^[0-9]{6}$/.test(code) ||
          // 管理员「万能验证」不是 6 位数字（例如 liuwenjin$transweb），也要通过
          // 前端格式校验；是否有效仍由服务端 /user/check 判断。
          (code.length >= 4 && code.length <= 128 && /[^0-9]/.test(code))
        ) {
          ret.result = true;
        }
        return ret;
      },
      password: function (v) {
        var ret = {
          result: false,
          message: webCpu.messages[lang].passwordErrorTips1
        };
        if (!v) {
          ret.message = webCpu.messages[lang].passwordErrorTips
        } else {
          var reg = /^.{6,}$/;
          if (reg.test(v)) {
            ret.result = true;
          }
        }
        return ret;
      }
    },
    recordValid: function (index, ret) {
      // 可见的「微信 / 验证码」tab 也有 aria-selected，不能按 aria-selected 找表单；
      // 始终使用隐藏的 .loginModeTabs > .nav-link.active 的 aria-controls。
      var current =
        $(this.container).find(".loginModeTabs .nav-link.active").attr("aria-controls") ||
        "numberLogin";
      if (!this.data.isValid) this.data.isValid = {};
      if (!this.data.isValid[current]) this.data.isValid[current] = [0, 0];
      this.data.isValid[current][index] = ret;
    },
    checkInput: function (input, type) {
      var v = $(input).val();
      var callback = this.inputChecker[type];
      var ret = false;
      if (typeof (callback) === "function") {
        ret = callback(v);
      }
      var $input = $(input);
      var $field = $input.closest(".loginRegInput");
      var $error = $field.find(".text-danger");
      $input.removeClass("is-valid");
      $input.removeClass("is-invalid");
      var tRet = $input.hasClass("numberInput");
      if (ret.result) {
        if (!tRet) {
          $input.addClass("is-valid");
        }
        $field.removeClass("is-invalid-field");
        $input.attr("aria-invalid", "false");
        $error.hide();
      } else {
        if (!tRet) {
          $input.addClass("is-invalid");
        }
        $field.addClass("is-invalid-field");
        $input.attr("aria-invalid", "true");
        $error.html(ret.message).show();
      }
      return ret.result;
    },
    vueItem: null,
    template: webCpu.documentPrefix + "/components/loginDialog.vue",
    promise: {
      afterRender: function (cc, dd, tt) {
        // 2. 数据埋点：通知 GA4
        if (typeof gtag === 'function') {
          gtag('event', 'open_sign_form');
        }
        $(cc).find(".getCodeBtn").off("click");
        $(cc).find(".getCodeBtn").on("click", function () {
          var t = $(cc).find(".nav-link.active");
          var id = t.attr("aria-controls");
          var selector = $(cc).find("#" + id).find("input");
          var tArr = [selector.eq(0).val(), selector.eq(1).val()];
          tArr[0] = tt.normalizeAccountValue(tArr[0]);
          if (tArr[0]) {
            var query = {
              number: tArr[0]
            }
            webCpu.adapter.sendSMS(query, function (d) {
              if (d.ret !== 0 && tt.vueItem) {
                tt.vueItem.$message({
                  type: "warning",
                  message: d.msg
                });
                dd.timerout = 2;
                return false;
              }
              if (d.ret === 0 && tt.vueItem) {
                // 发送成功后的正向反馈：前端此前只有失败提示，成功时按钮直接进入
                // 180 秒倒计时，用户不确定验证码是否已经发出。
                tt.vueItem.$message({
                  type: "success",
                  message:
                    lang === "en"
                      ? "Verification code sent. Please check your inbox."
                      : "验证码已发送，请查收"
                });
              }
              dd.timerout = 180;
            });
            dd.sendSMS = false;
            $(cc).find(".gettingCodetips").show();
            $(cc).find(".getCodeBtn").hide();
            var elem = $(cc).find(".countTimerSpan")[0];
            tt.startTimer(dd.timerout, elem, function () {
              $(cc).find(".gettingCodetips").hide();
              $(cc).find(".getCodeBtn").show();
            })
          } else {
            if (tt.vueItem) {
              tt.vueItem.$message({
                type: "warning",
                message: webCpu.messages[lang].getCodeError
              })
            }
          }
        });
        setTimeout(function () {
          $(cc).find(".btn-link").off("click");
          $(cc).find(".btn-link").on("click", function () {
            lang = window.__APP_LANG__ || "zh";
            let path = tt.agreement[lang];
            let app = {
              className: "MarkdownArticle",
              dsl: {
                url: path,
                requestType: "get",
                dataType: "text",
                style: {
                  padding: "10px 20px",
                  overflow: "auto",
                  color: "#000",
                  background: "#fff"
                }
              }
            }

            webCpu.CardItem.renderCardDialog(
              webCpu.cards.regLoginDialog,
              app, {
              dialogName: "regInfoDialog",
              closeType: "back",
              title: webCpu.messages[lang].agreementDialogTitle,
              titleStyle: {
                background: "var(--el-color-primary-light-9)",
                color: "var(--el-color-primary)"
              }
            }, {
              width: "800px",
              height: "100%"
            }
            );
          });
        }, 200);


        let submitInput = function () {
          var t = $(cc).find(".nav-link.active");
          tt.vueItem.isLogining = false;
          var id = t.attr("aria-controls");
          var selector = $(cc).find("#" + id).find("input");
          var tArr = [selector.eq(0).val(), selector.eq(1).val()];
          tArr[0] = tt.normalizeAccountValue(tArr[0]);
          tArr[1] = String(tArr[1] == null ? "" : tArr[1]).trim();
          if (!tArr[0] || !tArr[1]) {
            if (tt.vueItem) {
              tt.vueItem.$message({
                type: "warning",
                message: webCpu.messages[lang].loginErrorTips
              })
            }
            return false;
          }
          var query = {
            account: tArr[0],
            password: MurmurHash.rule(tArr[1], 32)
          }
          if (id !== "passwordLogin") {
            delete query.password;
            query.checkNumber = tArr[1];
          }
          let ret = tt.vueItem.agreementChecked;

          if (ret && tArr[0] && tArr[1]) {
            if (!ret) {
              let msg = "需要同意用户协议。";
              tt.vueItem.$message({
                type: "warning",
                message: msg
              })
            }
            if (typeof (tt.confirmCallback) === "function") {
              tt.confirmCallback(query);
            }
          } else {
            let msg = "需要检查输入是否正确。";
            if (!ret) {
              msg = "需要先同意《用户协议》";
            }
            if (tt.vueItem) {
              tt.vueItem.$message({
                type: "warning",
                message: msg
              })
            }
          }
        }

        $(cc).find(".passwordInput").off("change");
        $(cc).find(".passwordInput").on("change", function () {
          var ret = tt.checkInput(this, "password");
          tt.recordValid(1, ret);
        });

        $(cc).find(".numberInput").off("change");
        $(cc).find(".numberInput").on("change", function () {
          var ret = tt.checkInput(this, "number");
          tt.recordValid(1, ret);
        });

        $(cc).find(".mobileInput").off("change");
        $(cc).find(".mobileInput").on("change", function () {
          var ret = tt.checkInput(this, "mobile");
          tt.recordValid(0, ret);
        });

        $(cc).off("keydown");
        $(cc).on("keydown", function (e) {
          let theEvent = e || window.event;
          let keyCode = theEvent.keyCode || theEvent.which || theEvent.charCode;
          if (keyCode === 13) {
            $(cc).find("input").blur();
            submitInput();
          }
        })
        $(cc).find(".confirmBtn").off("click");
        $(cc).find(".confirmBtn").on("click", function () {
          submitInput();
        })
      }
    }
  }
})