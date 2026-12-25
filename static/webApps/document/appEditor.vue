<template>
  <div
    ref="appContainerArea"
    :style="{ padding: isSolo || content.isSolo ? '0px' : '' }"
    class="tw-w-full tw-h-full tw-pt-14 appContainerArea tw-relative tw-animate-fadeIn"
  >
    <el-card
      :style="paddingStyle"
      class="tw-w-full tw-h-full tw-shadow-lg tw-rounded-xl tw-border-0 tw-transform tw-transition-transform tw-duration-500"
    >
      <div ref="appContentItem" class="tw-w-full tw-h-full">...</div>
    </el-card>

    <!-- 毛玻璃高亮层：仅在编辑模式 + 有 hover 时显示 -->
    <div
      v-if="editMode && highlightRect"
      :type="highlightRect.type"
      class="editor-highlight"
      :style="{
        left: highlightRect.x + 'px',
        top: highlightRect.y + 'px',
        width: highlightRect.width + 'px',
        height: highlightRect.height + 'px',
      }"
    >
      <span
        style="float: right; margin-right: 40px; font-size: 12px; color: #999"
        v-if="
          highlightRect &&
          highlightRect.type === 'dialog' &&
          highlightRect.cfg.id
        "
        >{{ highlightRect.cfg.id }}</span
      >
      <div
        v-if="
          editMode &&
          highlightRect &&
          (highlightRect.type === 'appItem' || highlightRect.type === 'dialog')
        "
        class="editor-delete-btn-layer"
        @click.stop="handleDeleteClick"
      >
        ✕
      </div>
    </div>

    <slot v-if="!isSolo && !content.isSolo">
      <div
        :class="{ hasHeaderCta: !inIframe }"
        class="componentInfoArea tw-absolute tw-left-4 tw-top-4 tw-text-gray-500 tw-text-sm tw-font-medium tw-transition-opacity tw-duration-300"
      >
        <span
          v-if="hasEditPermission && !inIframe"
          class="settingPopoverItem publishStatusArea tw-align-middle tw-leading-none"
        >
          <el-dropdown
            v-if="!inIframe"
            class="opOptionItem tw-align-middle tw-leading-none"
            trigger="click"
            :persistent="true"
            :teleported="false"
            append-to="parent"
            style="margin-left: 5px; display: inline-block"
          >
            <span class="el-dropdown-link">
              <el-button
                text
                size="small"
                title="应用操作：复制、下载或设置权限"
                aria-label="应用操作：复制、下载或设置权限"
              >
                <el-icon>
                  <el-icon>
                    <memo />
                  </el-icon>
                </el-icon>
              </el-button>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="openAccessSettings">
                  <el-icon>
                    <lock />
                  </el-icon>
                  <span>权限设置</span>
                  <span
                    v-if="accessConfiguredCount"
                    class="access-menu-count"
                    aria-hidden="true"
                    >{{ accessConfiguredCount }}</span
                  >
                </el-dropdown-item>
                <el-dropdown-item @click="saveContent('saveContent', true)">
                  <el-icon>
                    <document-copy /> </el-icon
                  >{{ "复制" }}
                </el-dropdown-item>
                <el-dropdown-item @click="downloadApp()">
                  <el-icon>
                    <download /> </el-icon
                  >{{ "下载" }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-dropdown
            class="moreOptionItem tw-align-middle tw-leading-none"
            trigger="click"
            :persistent="true"
            :teleported="false"
            append-to="parent"
            style="margin-left: 5px; display: inline-block"
          >
            <span class="el-dropdown-link">
              <el-button
                text
                size="small"
                title="编辑应用"
                aria-label="编辑应用"
              >
                <el-icon>
                  <edit />
                </el-icon>
              </el-button>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="openConfigDialog()">{{
                  $t("selectModel")
                }}</el-dropdown-item>
                <el-dropdown-item @click="openPromptEditor()">{{
                  $t("editPrompt")
                }}</el-dropdown-item>
                <el-dropdown-item @click="editContentCode()">{{
                  $t("editResultApp")
                }}</el-dropdown-item>
                <el-dropdown-item @click="aigcPosterDialog()">{{
                  $t("aigcPoster")
                }}</el-dropdown-item>
                <el-dropdown-item
                  v-if="isPartner"
                  @click="openKnowledgesDialog()"
                  >{{ $t("openKnowledgesDialog") }}</el-dropdown-item
                >
                <el-dropdown-item v-if="isPartner" @click="editLoadingCode()">{{
                  $t("editLoadingApp")
                }}</el-dropdown-item>
                <el-dropdown-item v-if="isPartner" @click="openCodeEditor()">{{
                  $t("editCode")
                }}</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <span
            v-if="!inIframe"
            class="tw-align-middle tw-leading-none"
            style="margin-left: 10px; display: inline-block"
          >
            <el-popover
              placement="bottom-start"
              :width="300"
              :teleported="false"
              append-to="parent"
              trigger="click"
            >
              <template #reference>
                <el-button
                  size="small"
                  text
                  type="primary"
                  title="应用设置"
                  aria-label="应用设置"
                >
                  <el-icon>
                    <setting />
                  </el-icon>
                </el-button>
              </template>
              <template #default>
                <div style="width: 100%">
                  <div class="settingItem">
                    <span class="settingSpan">{{ "创意版权稅" }}:</span>
                    <el-input-number
                      :min="0"
                      :max="1"
                      :step="0.1"
                      v-model="currentSettings.taxRate"
                      @change="handleTaxChange"
                      placeholder="请输入创意版权税率"
                      size="small"
                      class="settingEditor"
                    >
                    </el-input-number>
                  </div>
                  <div class="settingItem">
                    <span class="settingSpan">{{ $t("publishStatus") }}:</span>
                    <span class="settingEditor">
                      <span
                        class="publishTimeSpan"
                        v-if="
                          currentSettings.publishStatus &&
                          currentSettings.publishTime
                        "
                      >
                        {{
                          new Date(currentSettings.publishTime).toLocaleString()
                        }}
                      </span>
                      <el-switch
                        style="margin-right: -4px"
                        v-model="currentSettings.publishStatus"
                        @change="handlePublishStatusChange"
                      ></el-switch>
                    </span>
                  </div>
                  <div class="settingItem">
                    <span class="settingSpan">应用截图:</span>
                    <div class="settingEditor">
                      <div class="buttonList">
                        <el-button
                          style="width: 80px; float: left"
                          size="small"
                          @click="updateAppImage()"
                          >更新截图</el-button
                        >
                        <el-button
                          style="width: 80px; float: right"
                          size="small"
                          @click="triggerFileInput()"
                          >本地图片</el-button
                        >
                      </div>
                      <div class="appImage">
                        <el-image
                          :preview-src-list="[currentSettings.appImage]"
                          fit="contain"
                          :src="currentSettings.appImage"
                        ></el-image>
                      </div>
                    </div>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">应用名称:</span>
                    <span
                      class="ellipsis titleSpan settingEditor"
                      :contenteditable="true"
                      :title="content.title"
                      v-html="sanitizeHtml(content.title)"
                      @blur="handleTitleChange"
                    ></span>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">功能介绍:</span>
                    <span
                      style="line-height: 1.5"
                      class="titleSpan settingEditor"
                      :contenteditable="true"
                      :title="content.introduce"
                      v-html="sanitizeHtml(content.introduce)"
                      @blur="handleIntroduceChange"
                    ></span>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">应用图标:</span>
                    <span
                      class="ellipsis titleSpan settingEditor"
                      :contenteditable="true"
                      :title="content.icon"
                      v-html="sanitizeHtml(content.icon)"
                      @blur="handleIconChange"
                    ></span>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">标签列表:</span>
                    <span
                      class="titleSpan settingEditor"
                      :contenteditable="true"
                      :title="(content.tags || []).join(',')"
                      v-html="sanitizeHtml((content.tags || []).join(','))"
                      @blur="handleTagsChange"
                    ></span>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">适用群体:</span>
                    <el-select
                      multiple
                      collapse-tags
                      collapse-tags-tooltip
                      allow-create
                      :teleported="false"
                      filterable
                      size="small"
                      @change="handleGradesChange"
                      v-model="content.grades"
                    >
                      <el-option
                        v-for="item in gradeOptions"
                        :label="item"
                        :key="item"
                        :value="item"
                        >{{ item }}</el-option
                      >
                    </el-select>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">应用类型:</span>
                    <el-select
                      size="small"
                      :teleported="false"
                      @change="handleTypeChange"
                      v-model="content.type"
                    >
                      <el-option
                        v-for="item in typeOptions"
                        :label="item"
                        :key="item"
                        :value="item"
                        >{{ item }}</el-option
                      >
                    </el-select>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">所属科目:</span>
                    <span
                      class="ellipsis titleSpan settingEditor"
                      :contenteditable="true"
                      :title="content.category"
                      v-html="sanitizeHtml(content.category)"
                      @blur="handleCategoryChange"
                    ></span>
                  </div>

                  <div class="settingItem">
                    <span class="settingSpan">创作者:</span>
                    <span
                      class="ellipsis titleSpan settingEditor"
                      :contenteditable="true"
                      :title="content.title"
                      v-html="sanitizeHtml(currentSettings.creator)"
                      @blur="handleAuthorChange"
                    ></span>
                  </div>
                </div>
              </template>
            </el-popover>
          </span>
        </span>
        <!-- 无编辑权限 / 未登录 / iframe 内：以标题替代工具栏，与组合输入框同高对齐 -->
        <span
          v-if="showAppTitle"
          class="appTitleArea"
          :class="{ 'is-clickable': inIframe }"
          :title="appTips"
          @click="handleAppTitleClick"
        >
          <span class="appTitleText">{{ content.title || "未命名应用" }}</span>
        </span>
        <!-- 组合输入：左侧图标 · 中间输入 · 右侧打开，合并为一个 32px 细线控件 -->
        <span class="entryNextAgent tw-align-middle">
          <span
            class="entryNextAgentCombo"
            :style="{ width: flag ? '200px' : '320px' }"
          >
            <span
              class="entryNextAgentIcon"
              aria-hidden="true"
              @click="focusEntryNextAgentInput()"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
                />
                <path
                  d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
                />
              </svg>
            </span>
            <el-input
              ref="entryNextAgentInput"
              clearable
              v-model="currentIdInput"
              size="small"
              class="entryNextAgentField"
              :aria-label="'Skill ID'"
              :placeholder="'输入 Skill ID'"
            ></el-input>
            <button
              type="button"
              class="entryNextAgentAction"
              title="打开"
              aria-label="打开"
              @click="entryNextAgent()"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M4.5 12h14" />
                <path d="M12.5 6l6 6-6 6" />
              </svg>
            </button>
          </span>
        </span>
      </div>
      <div
        v-if="!inIframe"
        class="buttonOptionArea tw-absolute tw-right-4 tw-top-2 tw-flex tw-gap-2 tw-pr-3"
      >
        <!-- 当前容器是 Agent（currentApp.name 为 agentGenerator）时新建 Agent，否则新建 Skill -->
        <el-button
          v-if="isAgentApp"
          slot="reference"
          size="small"
          @click="createNewApp('agent')"
          text
          type="primary"
        >
          新建 AI Agent <i class="bi bi-chevron-right"></i>
        </el-button>
        <el-button
          v-else
          slot="reference"
          size="small"
          @click="createNewApp('skill')"
          text
          type="primary"
        >
          新建 AI Skill <i class="bi bi-chevron-right"></i>
        </el-button>
      </div>
    </slot>
    <input
      ref="hiddenFileInput"
      type="file"
      accept="image/*"
      class="tw-hidden"
      @change="onFileSelected($event)"
      data-edit-id="109"
    />
    <el-dialog
      v-model="configDialog.visible"
      class="custom-dragging-style config-dialog app-editor-dialog"
      :title="configDialog.title"
      width="520"
      align-center
    >
      <el-form
        :label-width="configDialog.formData.labelWidth"
        label-position="left"
        :model="configDialog.value"
      >
        <el-form-item :label="configDialog.formData.data[0].label">
          <el-select
            size="small"
            @change="handleChangeConfig(configDialog.formData.data[0])"
            :placeholder="configDialog.formData.data[0].placeholder"
            v-model="configDialog.value[configDialog.formData.data[0].prop]"
          >
            <el-option
              :key="d.label"
              v-for="d in configDialog.formData.apiNameOptions || []"
              :value="d.value"
              :label="d.label"
              clearable
              >{{ d.label }}
            </el-option>
          </el-select>
        </el-form-item>
        <el-form-item
          v-if="configDialog.value.apiName === 'custom'"
          :label="configDialog.formData.data[1].label"
        >
          <el-input
            size="small"
            placeholder="输入 API 的 URL"
            v-model="configDialog.value[configDialog.formData.data[1].prop]"
            clearable
          ></el-input>
        </el-form-item>
        <el-form-item :label="configDialog.formData.data[2].label">
          <el-select
            size="small"
            v-if="configDialog.value.apiName !== 'custom'"
            @change="handleChangeConfig(configDialog.formData.data[2])"
            :placeholder="configDialog.formData.data[2].placeholder"
            v-model="configDialog.value[configDialog.formData.data[2].prop]"
            clearable
          >
            <el-option
              :key="d.value"
              v-for="d in configDialog.formData.modelMap[
                configDialog.value.apiName
              ] || []"
              :value="d.value"
              :label="d.label"
              >{{ d.label }}
            </el-option>
          </el-select>
          <el-input
            size="small"
            v-else
            placeholder="输入模型参数名称"
            v-model="configDialog.value[configDialog.formData.data[2].prop]"
            clearable
          ></el-input>
        </el-form-item>
        <el-form-item
          v-if="configDialog.value.apiName === 'custom'"
          :label="configDialog.formData.data[3].label"
        >
          <el-input
            size="small"
            type="password"
            :placeholder="configDialog.formData.data[3].placeholder"
            v-model="configDialog.value[configDialog.formData.data[3].prop]"
            clearable
          ></el-input>
        </el-form-item>
        <el-form-item label="价格(输入)">
          <span v-if="configDialog.value.apiName !== 'custom'">
            {{ currentPrice.in || "[需联系创作者]" }}
          </span>
          <el-input-number
            style="margin-right: 5px"
            :min="1000"
            size="small"
            v-else
            v-model="configDialog.value.inputPrice"
          ></el-input-number>
          <span class="price-unit">(积分 / 百万 tokens)</span>
        </el-form-item>
        <el-form-item label="价格(输出)">
          <span v-if="configDialog.value.apiName !== 'custom'">
            {{ currentPrice.out || "[需联系创作者]" }}
          </span>
          <el-input-number
            :min="1000"
            style="margin-right: 5px"
            size="small"
            v-else
            v-model="configDialog.value.outputPrice"
          ></el-input-number>
          <span class="price-unit">(积分 / 百万 tokens)</span>
        </el-form-item>
        <el-form-item label="佣金比例">
          {{ taxRate.base }} (创作者: {{ taxRate.author }}, 平台:
          {{ taxRate.platform }})
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="configDialog.visible = false">取消</el-button>
          <el-button type="primary" @click="confirmSelected()">
            确认
          </el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog
      v-model="knowledgesDialog.visible"
      :title="knowledgesDialog.title"
      width="640"
      class="custom-dragging-style knowledge-dialog app-editor-dialog"
      align-center
    >
      <div class="knowledges-dialog-body">
        <div
          v-for="(kb, index) in content.knowledges"
          :key="index"
          class="knowledge-item"
        >
          <div class="knowledge-item-header">
            <span class="knowledge-item-title">知识库 {{ index + 1 }}</span>
            <el-button
              type="danger"
              text
              size="small"
              @click="removeKnowledge(index)"
              >删除</el-button
            >
          </div>
          <el-form label-width="70px" label-position="left" :model="kb">
            <el-form-item label="名称">
              <el-input
                v-model.trim="kb.name"
                size="small"
                placeholder="知识库名称"
                clearable
              ></el-input>
            </el-form-item>
            <el-form-item label="ID">
              <el-input
                v-model.trim="kb.id"
                size="small"
                placeholder="知识库 ID"
                clearable
              >
                <template #append>
                  <el-button
                    size="small"
                    icon="Link"
                    @click="openKnowledgeIndex(kb)"
                    >索引</el-button
                  >
                </template>
              </el-input>
            </el-form-item>
            <el-form-item label="描述">
              <el-input
                v-model="kb.description"
                size="small"
                type="textarea"
                :rows="2"
                placeholder="知识库描述（选填）"
                clearable
              ></el-input>
            </el-form-item>
          </el-form>
        </div>
        <el-button
          type="primary"
          plain
          size="small"
          class="add-knowledge-btn"
          @click="addKnowledge"
          >+ 添加知识库</el-button
        >
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="knowledgesDialog.visible = false">取消</el-button>
          <el-button type="primary" @click="confirmKnowledges">确认</el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 生成海报前确认积分消耗：确认后才填入描述并自动开始生成 -->
    <el-dialog
      v-model="posterConfirm.visible"
      class="custom-dragging-style poster-confirm-dialog app-editor-dialog"
      title="生成海报"
      width="520"
      align-center
      :close-on-click-modal="false"
    >
      <div class="poster-confirm">
        <p class="poster-confirm-lead">{{ posterConfirm.lead }}</p>
        <div class="poster-confirm-cost" role="status">
          <span class="poster-confirm-cost-label">预计消耗积分</span>
          <strong class="poster-confirm-cost-value">300 ~ 600</strong>
        </div>
        <p class="poster-confirm-tip">
          实际消耗以生成结果为准。确认后将自动填入{{
            posterConfirm.fieldsLabel
          }}，并立即开始生成海报。
        </p>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="posterConfirm.visible = false">取消</el-button>
          <el-button type="primary" @click="confirmPosterGenerate"
            >确认并生成</el-button
          >
        </div>
      </template>
    </el-dialog>

    <!-- 权限设置：接收人手机号 / 解锁时间 / 拆开密码持久化到当前应用记录 -->
    <el-dialog
      v-model="accessDialogVisible"
      class="custom-dragging-style permission-dialog app-editor-dialog"
      title="权限设置"
      width="520"
      align-center
      :close-on-click-modal="false"
      :close-on-press-escape="!accessSaving"
      :show-close="!accessSaving"
      @closed="handleAccessDialogClosed"
    >
      <p class="permission-dialog-lead">
        控制谁能查看应用内容，以及什么时候可以查看。
      </p>
      <div class="permission-form">
        <div class="permission-field">
          <label for="app-access-phone">接收人手机号</label>
          <input
            id="app-access-phone"
            v-model="accessForm.phone"
            type="tel"
            inputmode="numeric"
            maxlength="11"
            autocomplete="off"
            placeholder="留空表示不限制手机号"
          />
          <p>只有这个手机号登录的账号才能查看；可以留空。</p>
        </div>

        <div class="permission-field">
          <label for="app-access-unlock">解锁时间</label>
          <input
            id="app-access-unlock"
            v-model="accessForm.unlockAtText"
            type="datetime-local"
          />
          <p>未到时间时只显示倒计时；留空表示立即解锁。</p>
        </div>

        <div class="permission-field">
          <label for="app-access-password">拆开密码</label>
          <input
            id="app-access-password"
            v-model="accessForm.password"
            type="password"
            autocomplete="new-password"
            placeholder="留空表示不修改；设置后需输入密码"
          />
          <p>
            密码只保存 MurmurHash 密文，不保存明文。当前{{
              accessSettings.hasPassword ? "已设置" : "未设置"
            }}密码。
          </p>
        </div>

        <label v-if="accessSettings.hasPassword" class="permission-clear">
          <input v-model="accessForm.clearPassword" type="checkbox" />
          <span>清除已设置的密码</span>
        </label>

        <p v-if="accessFormError" class="permission-message is-error" role="alert">
          {{ accessFormError }}
        </p>
        <p
          v-if="accessSaveMessage"
          class="permission-message is-success"
          role="status"
        >
          {{ accessSaveMessage }}
        </p>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button :disabled="accessSaving" @click="closeAccessSettings"
            >取消</el-button
          >
          <el-button
            type="primary"
            :loading="accessSaving"
            :disabled="accessSaving"
            @click="saveAccessSettings"
            >{{ accessSaving ? "保存中…" : "保存权限设置" }}</el-button
          >
        </div>
      </template>
    </el-dialog>

    <!-- 访问控制：非作者未满足接收人 / 解锁时间 / 拆开密码时，不渲染应用内容 -->
    <div
      v-if="!accessAllowed"
      class="access-gate"
      :class="'is-' + (accessBlockReason || 'blocked')"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-access-gate-title"
    >
      <div class="access-gate-card">
        <span class="access-gate-eyebrow">PRIVATE APP · 仅限授权访问</span>
        <h3 id="app-access-gate-title" class="access-gate-title">
          {{ accessGateTitle }}
        </h3>
        <p class="access-gate-desc">{{ accessGateMessage }}</p>

        <div
          v-if="accessBlockReason === 'time'"
          class="access-gate-countdown"
          aria-live="polite"
        >
          <div class="access-gate-clock">
            <b>{{ accessCountdown.days }}</b><span>天</span>
          </div>
          <div class="access-gate-clock">
            <b>{{ accessCountdown.hours }}</b><span>时</span>
          </div>
          <div class="access-gate-clock">
            <b>{{ accessCountdown.minutes }}</b><span>分</span>
          </div>
          <div class="access-gate-clock">
            <b>{{ accessCountdown.seconds }}</b><span>秒</span>
          </div>
        </div>

        <form
          v-else-if="accessBlockReason === 'password'"
          class="access-gate-password"
          @submit.prevent="submitAccessPassword"
        >
          <label for="app-access-gate-password">拆开密码</label>
          <div class="access-gate-password-row">
            <input
              id="app-access-gate-password"
              v-model="accessPasswordInput"
              type="password"
              autocomplete="off"
              placeholder="输入作者设置的密码"
            />
            <button type="submit">解锁查看</button>
          </div>
          <p
            v-if="accessPasswordError"
            class="access-gate-password-error"
            role="alert"
          >
            {{ accessPasswordError }}
          </p>
        </form>

        <p v-else class="access-gate-account">
          当前账号：{{ accessCurrentAccountLabel }}
        </p>

        <p class="access-gate-foot">
          <template v-if="accessSettings.maskedPhone">
            接收人 {{ accessSettings.maskedPhone }} · 只有 TA 能查看
          </template>
          <template v-else>满足解锁条件后即可查看。</template>
        </p>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    let cachedSettings = {};
    try {
      cachedSettings = JSON.parse(localStorage.currentSettings || "{}") || {};
    } catch (e) {
      cachedSettings = {};
    }
    if (
      !cachedSettings ||
      typeof cachedSettings !== "object" ||
      Array.isArray(cachedSettings)
    ) {
      cachedSettings = {};
    }
    return {
      // 模式 & 高亮相关
      editMode: false, // false = 使用模式，true = 编辑模式
      highlightRect: null, // { x, y, width, height }
      lastHoveredEl: null,
      currentIdInput: "",
      typeOptions: [
        "创作生成类",
        "创意写作类",
        "营销推广类",
        "学习辅导类",
        "社交互动类",
        "其他",
      ],
      gradeOptions: ["小学", "初中", "高中", "大学", "职场", "其他"],
      runtimeTemplate: "", // 实际拿去给 webCpu 渲染的模板（带 data-edit-id）
      nodeCounter: 0, // 自增 id
      nodeMap: {}, // 可选：后面要做 AST 可用
      isDownloading: false,
      defaultModel: "Kimi-K2-Instruct",
      defaultPlatform: "白山云",
      knowledgesDialog: {
        visible: false,
        title: "配置可选知识库",
        data: [
          {
            id: "",
            name: "",
            description: "",
          },
        ],
      },
      posterConfirm: {
        visible: false,
        lead: "",
        fieldsLabel: "",
      },
      configDialog: {
        visible: false,
        editMode: false,
        value: {
          apiName: "",
          model: "",
        },
        title: "配置 AI 算力",
        formData: {
          labelWidth: 100,
          taxRateMap: {
            白山云: 0.1,
            modelRouter: 0.1,
          },
          priceMap: {},
          modelMap: {
            国外: [],
            国内: [],
          },
          apiNameOptions: [
            {
              label: "国外(默认)",
              value: "国外",
            },
            {
              label: "国内(默认)",
              value: "国内",
            },
            {
              label: "自定义",
              value: "custom",
            },
          ],
          data: [
            {
              label: "算力供应商",
              prop: "apiName",
              placeholder: "选择一个平台",
            },
            {
              label: "API URL",
              prop: "url",
              placeholder: "请输入 API 的 URL",
            },
            {
              label: "模型名称",
              prop: "model",
              placeholder: "选择一个模型",
            },
            {
              label: "API Key",
              prop: "apiKey",
              placeholder: "请输入 API Key",
            },
          ],
        },
      },
      content: {
        title: "我的应用",
        description: "功能描述",
        code: "<div><div>测试1</div><div>测试2</div></div>",
        apiName: "",
      },
      flag: WebTool.adjustSize([false, false, true]),
      documentMeta: {},
      currentSettings: Object.assign({ publishStatus: false }, cachedSettings),
      // 权限设置：接收人手机号 / 解锁时间 / 拆开密码（只存哈希）
      accessDialogVisible: false,
      accessSaving: false,
      accessFormError: "",
      accessSaveMessage: "",
      accessForm: {
        phone: "",
        unlockAtText: "",
        password: "",
        clearPassword: false,
      },
      accessNow: Date.now(),
      accessUnlocked: false,
      accessPasswordInput: "",
      accessPasswordError: "",
      accessAccounts: [],
      priceOptions: [0, 1000, 2000, 5000, 10000, 20000],
      isPartner: false,
      isPreviewing: false,
      isSolo: WebTool.urlQuery(location.href, "solo"),
      isLogined: localStorage.folderName,
      inIframe: window.parent !== window,
      appItem: {
        className: "ElementVueItem",
        task: {
          template: "",
          data: {
            accountData: null,
          },
          style: {
            width: "100%",
            height: "100%",
            overflow: "auto",
          },
        },
      },
      interface: {
        setDocumentAttribute: {
          url: "/user/setDocumentStatus",
          method: "post",
          dataType: "json",
        },
      },
      changeDescription: "",
      isCopying: false,
      loading: false,
    };
  },
  mounted() {
    this.loadHaraTheme();
    // 组件挂载后初始化逻辑
    this.init();
    this.adapter = webCpu.initAdapter(this.interface);
    if (
      aigcInterface &&
      aigcInterface.interface &&
      aigcInterface.interface.aigcGateway
    ) {
      this.defaultModel = aigcInterface.interface.aigcGateway.query.model;
      this.defaultPlatform = aigcInterface.interface.aigcGateway.query.apiName;
      aigcInterface.updateModelList((tData) => {
        this.configDialog.formData.priceMap =
          tData.priceMap || this.configDialog.formData.priceMap;
        this.configDialog.formData.modelMap =
          tData.modelMap || this.configDialog.formData.modelMap;
      });
    }
    webCpu.mitt.on("persona-prompt", (d) => {
      this.openPromptEditor();
    });

    webCpu.mitt.on("knowledge-base", (d) => {
      this.openKnowledgesDialog();
    });
    // 支持极简工作流
    this.setupWorkflow();
    this.refreshAccessSession();
    this._accessClock = setInterval(() => {
      this.accessNow = Date.now();
    }, 1000);
  },
  beforeUnmount() {
    // 组件销毁时清理未关闭的加载遮罩，避免遮罩残留。
    this.hideDialogLoading();
    if (this._accessClock) {
      clearInterval(this._accessClock);
      this._accessClock = null;
    }
    if (this._accessCloseTimer) {
      clearTimeout(this._accessCloseTimer);
      this._accessCloseTimer = null;
    }
  },
  computed: {
    // 当前应用配置名：优先取容器下发的 currentApp，其次取全局 publishInfo
    currentAppName() {
      let app = this.currentApp || {};
      if (app.name) return String(app.name);
      let publishInfo =
        (webCpu.appConfig && webCpu.appConfig.publishInfo) || {};
      return String(publishInfo.appName || "");
    },
    // agentGenerator -> Agent 容器；appGenerator 等 -> Skill 容器
    isAgentApp() {
      return /agent/i.test(this.currentAppName);
    },
    taxRate() {
      math.config({
        number: "BigNumber",
        precision: 20, // 根据业务调整精度
      });
      let rate = this.currentSettings.taxRate || 0.1;
      return {
        base: rate,
        author: math.evaluate(`0.7 * ${rate}`),
        platform: math.evaluate(`0.3 * ${rate}`),
      };
    },
    appTips() {
      this.currentSettings = this.currentSettings || {};
      let tips = `${this.content.title}（创作者: ${
        this.currentSettings.creator || "匿名"
      }）`;
      return tips;
    },
    currentPrice() {
      let tPrice =
        this.configDialog.formData.priceMap[
          this.configDialog.value.model || this.defaultModel
        ] || {};
      return tPrice;
    },
    isSingleAgent() {
      let ret = false;
      let code = this.content.code;
      try {
        let dsl = webCpu.getDslData(code);
        if (dsl && typeof dsl.methods.handleGenerate === "function") {
          ret = true;
        }
      } catch (e) {}
      return ret;
    },
    paddingStyle() {
      let ret = {
        paddingTop: "0px",
        paddingLeft: "0px",
        paddingRight: "0px",
        paddingBottom: "0px",
      };
      if (this.isSolo || this.content.isSolo) {
        ret.paddingTop = "0px";
        ret.paddingLeft = "0px";
        ret.paddingRight = "0px";
        ret.paddingBottom = "0px";
      }
      return ret;
    },
    isLoggedIn() {
      // 账号目录标记：登录时写入，退出登录时被清空
      return !!localStorage.folderName;
    },
    editable() {
      // 未登录一律不可编辑。localStorage.editable 由页面渲染时写入，
      // 退出登录不会清空，残留的 "true" 不能单独作为权限依据。
      if (!this.isLoggedIn) {
        return false;
      }

      // 已知文档归属时，以「当前账号是否为文档归属者」为准（与 container.vue 一致）
      const metaFolder = this.documentMeta && this.documentMeta.folderName;
      if (metaFolder) {
        return metaFolder === localStorage.folderName;
      }

      // 文档元信息尚未就绪时，退回页面写入的可编辑标记
      return !!(localStorage.editable && localStorage.editable !== "false");
    },
    // 统一权限判断：未登录 / 非归属者都不展示操作入口
    hasEditPermission() {
      return this.editable === true;
    },
    // 有权限且非 iframe 时展示工具栏；其余情况（无权限 / 未登录 / iframe）展示标题
    showAppTitle() {
      return this.inIframe || !this.hasEditPermission;
    },
    accessSettings() {
      let raw =
        (this.currentSettings && this.currentSettings.access) || {};
      if (typeof raw === "string") {
        try {
          raw = JSON.parse(raw) || {};
        } catch (e) {
          raw = {};
        }
      }
      if (!raw || typeof raw !== "object") raw = {};
      const phone = this.normalizeAccessPhone(
        raw.recipientPhone || raw.phone || ""
      );
      const hash = String(raw.passwordHash || "").trim();
      return {
        recipientPhone: phone,
        unlockAt: Number(raw.unlockAt) || 0,
        passwordHash: hash,
        hasPassword: !!hash,
        maskedPhone: this.maskAccessPhone(phone),
      };
    },
    accessEnabled() {
      const config = this.accessSettings;
      return !!(
        config.recipientPhone ||
        config.unlockAt > 0 ||
        config.passwordHash
      );
    },
    accessRecipientMatch() {
      const target = this.accessSettings.recipientPhone;
      if (!target) return true;
      const accounts = this.accessAccounts || [];
      return accounts.indexOf(target) !== -1;
    },
    accessBlockReason() {
      if (this.hasEditPermission) return "";
      if (!this.accessEnabled) return "";
      if (!this.accessRecipientMatch) return "recipient";
      if (this.accessSettings.unlockAt > this.accessNow) return "time";
      if (this.accessSettings.passwordHash && !this.accessUnlocked) {
        return "password";
      }
      return "";
    },
    accessAllowed() {
      return !this.accessBlockReason;
    },
    accessCurrentAccountLabel() {
      const accounts = this.accessAccounts || [];
      if (!accounts.length) return "未登录";
      return this.maskAccessPhone(accounts[0]);
    },
    accessCountdown() {
      const total = Math.max(0, this.accessSettings.unlockAt - this.accessNow);
      const pad = (value) => String(value).padStart(2, "0");
      return {
        days: pad(Math.floor(total / 86400000)),
        hours: pad(Math.floor((total % 86400000) / 3600000)),
        minutes: pad(Math.floor((total % 3600000) / 60000)),
        seconds: pad(Math.floor((total % 60000) / 1000)),
      };
    },
    accessUnlockLabel() {
      const stamp = this.accessSettings.unlockAt;
      if (!stamp) return "";
      const date = new Date(stamp);
      const pad = (value) => String(value).padStart(2, "0");
      return (
        date.getFullYear() +
        "年" +
        (date.getMonth() + 1) +
        "月" +
        date.getDate() +
        "日 " +
        pad(date.getHours()) +
        ":" +
        pad(date.getMinutes())
      );
    },
    accessGateTitle() {
      const reason = this.accessBlockReason;
      if (reason === "time") return "还没到解锁时间";
      if (reason === "password") return "这个应用已加锁";
      if (reason === "recipient") return "当前账号没有查看权限";
      return "暂时无法查看这个应用";
    },
    accessGateMessage() {
      const reason = this.accessBlockReason;
      if (reason === "time") {
        return (
          "这个应用将在 " +
          this.accessUnlockLabel +
          " 解锁，请稍后再来。"
        );
      }
      if (reason === "password") {
        return "输入作者设置的访问密码，才能查看应用内容。";
      }
      if (reason === "recipient") {
        return (
          "这个应用仅限 " +
          (this.accessSettings.maskedPhone || "指定接收人") +
          " 查看，请用接收人手机号登录后再打开。"
        );
      }
      return "当前账号暂时不能查看这个应用。";
    },
    accessConfiguredCount() {
      const config = this.accessSettings;
      return (
        (config.recipientPhone ? 1 : 0) +
        (config.unlockAt ? 1 : 0) +
        (config.passwordHash ? 1 : 0)
      );
    },
  },
  watch: {
    // 切回使用模式时，清除高亮
    editMode(val) {
      const appArea = this.$refs.appContainerArea;
      if (!val) {
        this.highlightRect = null;
        this.lastHoveredEl = null;
        $(appArea).find("[data-has-dialog=true]").attr("dialogDisabled", "");
      } else {
        $(appArea).find("[data-has-dialog=true]").attr("dialogDisabled", true);
      }
    },
    accessAllowed(value) {
      if (value) this.mountPreviewApp();
    },
  },
  methods: {
    // 加载原研哉「白与空」主题（仅视觉层，不改变任何交互逻辑）
    loadHaraTheme() {
      if (document.getElementById("hara-theme-css")) return;
      const link = document.createElement("link");
      link.id = "hara-theme-css";
      link.rel = "stylesheet";
      link.href = "/common/hara.css";
      document.head.appendChild(link);
    },
    sanitizeHtml(html) {
      return window.WebTool && typeof window.WebTool.sanitizeHtml === "function"
        ? window.WebTool.sanitizeHtml(html)
        : html;
    },
    normalizeAccessPhone(value) {
      let digits = String(value || "").replace(/\D/g, "");
      if (digits.length === 13 && digits.indexOf("86") === 0) {
        digits = digits.slice(2);
      }
      return digits;
    },
    maskAccessPhone(value) {
      const digits = this.normalizeAccessPhone(value);
      if (!digits) return "";
      if (digits.length <= 4) return digits;
      return digits.slice(0, 3) + "****" + digits.slice(-4);
    },
    formatAccessInput(stamp) {
      const time = Number(stamp) || 0;
      if (!time) return "";
      const date = new Date(time);
      const pad = (value) => String(value).padStart(2, "0");
      return (
        date.getFullYear() +
        "-" +
        pad(date.getMonth() + 1) +
        "-" +
        pad(date.getDate()) +
        "T" +
        pad(date.getHours()) +
        ":" +
        pad(date.getMinutes())
      );
    },
    hashAccessPassword(value) {
      const text = String(value === undefined || value === null ? "" : value);
      if (!text) return "";
      try {
        const hashApi =
          typeof MurmurHash !== "undefined"
            ? MurmurHash
            : (typeof window !== "undefined" ? window.MurmurHash : null);
        if (hashApi && typeof hashApi.rule === "function") {
          const normalized =
            typeof text.normalize === "function" ? text.normalize("NFC") : text;
          return String(hashApi.rule(normalized, 31));
        }
      } catch (e) {
        /* 哈希不可用时由保存 / 校验流程给出明确提示 */
      }
      return "";
    },
    readAccessAccounts(serverData) {
      const list = [];
      const push = (value) => {
        const phone = this.normalizeAccessPhone(value);
        if (phone && list.indexOf(phone) === -1) list.push(phone);
      };
      const source =
        serverData && typeof serverData === "object"
          ? (serverData.data && typeof serverData.data === "object"
            ? serverData.data
            : serverData)
          : null;
      const serverAccountFields = source
        ? [
          source.account,
          source.phone,
          source.mobile,
          source.username,
          source.name,
        ].filter(Boolean)
        : [];
      if (serverAccountFields.length) {
        /* 服务端登录态是权威来源：有服务端账号时不再混入可能属于上一个账号的本地缓存 */
        push(source.account);
        push(source.phone);
        push(source.mobile);
        push(source.username);
        push(source.name);
        return list;
      }
      try {
        push(localStorage.getItem("account"));
        push(localStorage.getItem("userName"));
      } catch (e) {
        /* 忽略存储异常 */
      }
      try {
        const info = JSON.parse(localStorage.getItem("userInfo") || "{}");
        if (info && typeof info === "object") {
          push(info.account);
          push(info.phone);
          push(info.mobile);
          push(info.username);
          push(info.name);
        }
      } catch (e) {
        /* userInfo 损坏时只用其他来源 */
      }
      return list;
    },
    refreshAccessSession() {
      const localAccounts = this.readAccessAccounts();
      if (!this.accessAccounts.length && localAccounts.length) {
        this.accessAccounts = localAccounts;
      }
      const api =
        typeof window !== "undefined" ? window.aigcInterface : null;
      if (
        !this.accessSettings.recipientPhone ||
        this.hasEditPermission ||
        !api ||
        typeof api.getUserInfo !== "function"
      ) {
        return;
      }
      let token = "";
      try {
        token = localStorage.getItem("transweb-token") || "";
      } catch (e) {
        token = "";
      }
      if (!token || this._accessSessionPending) return;
      const seq = Number(this._accessSessionSeq || 0) + 1;
      this._accessSessionSeq = seq;
      this._accessSessionPending = true;
      try {
        api.getUserInfo((response) => {
          if (seq !== this._accessSessionSeq) return;
          this._accessSessionPending = false;
          if (!response || Number(response.ret) !== 0 || !response.data) {
            return;
          }
          this.applyAccessSession(response.data);
        });
      } catch (e) {
        if (seq === this._accessSessionSeq) {
          this._accessSessionPending = false;
        }
      }
    },
    applyAccessSession(data) {
      const info =
        data && data.data && typeof data.data === "object"
          ? data.data
          : data || {};
      this.accessAccounts = this.readAccessAccounts(info);
      /* 登录回调不一定同步 account / userInfo，这里顺手补齐，保证手机号比对可用 */
      try {
        if (info.account) {
          localStorage.setItem("account", String(info.account));
        }
        const oldInfo = JSON.parse(localStorage.getItem("userInfo") || "{}");
        localStorage.setItem(
          "userInfo",
          JSON.stringify(Object.assign({}, oldInfo || {}, info))
        );
      } catch (e) {
        /* 隐私模式 / 存储禁用时忽略 */
      }
    },
    openAccessSettings() {
      if (!this.hasEditPermission) return;
      const config = this.accessSettings;
      this.accessForm = {
        phone: config.recipientPhone || "",
        unlockAtText: this.formatAccessInput(config.unlockAt),
        password: "",
        clearPassword: false,
      };
      this.accessFormError = "";
      this.accessSaveMessage = "";
      this.accessPasswordInput = "";
      this.accessPasswordError = "";
      this.accessDialogVisible = true;
    },
    closeAccessSettings() {
      if (this.accessSaving) return;
      if (this._accessCloseTimer) {
        clearTimeout(this._accessCloseTimer);
        this._accessCloseTimer = null;
      }
      this.accessDialogVisible = false;
      this.accessFormError = "";
      this.accessSaveMessage = "";
      this.accessForm.password = "";
    },
    handleAccessDialogClosed() {
      if (this._accessCloseTimer) {
        clearTimeout(this._accessCloseTimer);
        this._accessCloseTimer = null;
      }
      this.accessFormError = "";
      this.accessSaveMessage = "";
      this.accessForm.password = "";
      this.accessForm.clearPassword = false;
    },
    saveAccessSettings() {
      if (this.accessSaving) return;
      if (!this.hasEditPermission) {
        this.accessFormError = "只有当前应用的创建者可以设置权限。";
        return;
      }
      const phone = this.normalizeAccessPhone(this.accessForm.phone);
      if (phone && phone.length !== 11) {
        this.accessFormError = "接收人手机号需要是 11 位手机号，或留空。";
        return;
      }
      let unlockAt = 0;
      const unlockText = String(this.accessForm.unlockAtText || "").trim();
      if (unlockText) {
        const stamp = new Date(unlockText).getTime();
        if (!isFinite(stamp) || stamp <= 0) {
          this.accessFormError = "解锁时间格式不正确，请重新选择。";
          return;
        }
        unlockAt = stamp;
      }
      const previousHash = this.accessSettings.passwordHash;
      let passwordHash = previousHash;
      const password = String(this.accessForm.password || "");
      if (this.accessForm.clearPassword) passwordHash = "";
      if (password.trim()) {
        if (password.trim().length < 4) {
          this.accessFormError = "拆开密码至少需要 4 个字符。";
          return;
        }
        passwordHash = this.hashAccessPassword(password.trim());
        if (!passwordHash) {
          this.accessFormError =
            "当前环境缺少 MurmurHash，无法加密密码，请刷新后重试。";
          return;
        }
      }
      const documentId =
        WebTool.urlQuery(location.href, "id") ||
        (this.documentMeta && this.documentMeta.documentId) ||
        "";
      if (!documentId) {
        this.accessFormError =
          "未找到当前应用记录，无法保存权限设置；请刷新页面后重试。";
        return;
      }
      const nextAccess = {
        recipientPhone: phone,
        unlockAt: unlockAt,
        passwordHash: passwordHash,
      };
      this.accessSaving = true;
      this.accessFormError = "";
      this.accessSaveMessage = "";
      this.setDocumentAttribute(
        {
          key: "access",
          value: nextAccess,
        },
        () => {
          this.accessSaving = false;
          this.currentSettings.access = nextAccess;
          try {
            const cached = JSON.parse(
              localStorage.currentSettings || "{}"
            ) || {};
            cached.access = nextAccess;
            localStorage.currentSettings = JSON.stringify(cached);
          } catch (e) {
            /* localStorage 不可用时忽略，页面内状态已更新 */
          }
          if (previousHash !== passwordHash) {
            this.accessUnlocked = false;
            this.accessPasswordInput = "";
            this.accessPasswordError = "";
          }
          this.accessSaveMessage = "权限设置已保存。";
          this.accessForm.password = "";
          this.accessForm.clearPassword = false;
          if (this._accessCloseTimer) clearTimeout(this._accessCloseTimer);
          this._accessCloseTimer = setTimeout(() => {
            this._accessCloseTimer = null;
            if (!this.accessSaving) this.accessDialogVisible = false;
          }, 900);
        },
        () => {
          this.accessSaving = false;
          this.accessFormError = "权限设置保存失败，请稍后重试。";
        }
      );
    },
    submitAccessPassword() {
      const input = String(this.accessPasswordInput || "").trim();
      if (!input) {
        this.accessPasswordError = "请输入拆开密码。";
        return;
      }
      const hash = this.hashAccessPassword(input);
      if (!hash) {
        this.accessPasswordError =
          "当前环境缺少 MurmurHash，无法校验密码，请刷新后重试。";
        return;
      }
      if (hash === this.accessSettings.passwordHash) {
        this.accessUnlocked = true;
        this.accessPasswordInput = "";
        this.accessPasswordError = "";
      } else {
        this.accessPasswordError = "密码不正确，请再试一次。";
      }
    },
    entryResultItem(documentId, dataId, from) {
      let params = WebTool.urlQuery(location.href);
      if (params.id === documentId && params.dataId === dataId) {
        return false;
      }
      let url = webCpu.documentPrefix;
      params.id = documentId;
      params.dataId = dataId;
      params.auto = from === "timer";
      delete params.inputItem;
      url = WebTool.attachParams(url, params);
      location.href = url;
      if (window.parent !== window) {
        window.parent.postMessage(
          {
            type: "IFRAME_URL_CHANGE",
            url: url,
          },
          "*"
        );
      }
    },
    // iframe 内点击标题打开独立页面，普通页面下标题只做展示
    handleAppTitleClick() {
      if (this.inIframe) {
        this.openCurrentPage();
      }
    },
    // 点击左侧图标时聚焦输入框，让整块组合控件响应一致
    focusEntryNextAgentInput() {
      const field = this.$refs.entryNextAgentInput;
      if (field && typeof field.focus === "function") {
        field.focus();
      }
    },
    entryNextAgent(from) {
      let arr = webCpu.currentVueItem.versionList || [];
      let i = webCpu.currentVueItem.currentVersionIndex || 0;
      let id = (arr[i] || {})._id;
      let agentId = this.currentIdInput || webCpu.appConfig.defaultAgentId;
      console.log("this.currentIdInput", this.currentIdInput);
      let params = WebTool.urlQuery(location.href);
      let url = `https://transweb.cn/`;
      params.id = agentId;
      if (id) {
        let w = params.workflow;
        if (w) {
          params.auto = true;
          if (!this.currentIdInput) {
            //最后的节点
            this.entryResultItem(arr[i].documentId, id, from);
          } else {
            params.inputItem = id;
            url = WebTool.attachParams(url, params);
            if (window.parent !== window) {
              window.parent.postMessage(
                {
                  type: "IFRAME_URL_CHANGE",
                  url: url,
                },
                "*"
              );
            }
            //location.href = url;
          }
        } else {
          params = {
            auto: true,
            inputItem: id,
            id: agentId,
          };
          url = WebTool.attachParams(url, params);
          window.open(url, "blank");
        }
      } else {
        this.$confirm(
          "当前 Agent 未成功生成内容，就直接跳转吗？",
          webCpu.messages[lang].confirmDialogTitle,
          {
            confirmButtonText: webCpu.messages[lang].confirmYes,
            cancelButtonText: webCpu.messages[lang].confirmNo,
            type: "warning",
          }
        ).then(() => {
          delete params.inputItem;
          delete params.dataItem;
          url = WebTool.attachParams(url, params);
          location.href = url;
        });
      }
    },
    openCurrentPage() {
      let url = location.origin;
      let params = WebTool.urlQuery(location.href);
      delete params.workflow;
      delete params.headerHidden;
      delete params.solo;
      url = WebTool.attachParams(url, params);
      window.open(url, "blank");
    },
    watchTaskResult: function () {
      this.isWatching = true;
      webCpu.mitt.on("accountDataModified", (value) => {
        console.log("accountDataModified: ", value);
        if (!this.isWatching) {
          return false;
        }

        let i = webCpu.currentVueItem.currentVersionIndex || 0;
        let id = WebTool.urlQuery(location.href, "id");
        let dataId = WebTool.urlQuery(location.href, "dataId");
        let w = WebTool.urlQuery(location.href, "workflow") || "";
        w = w.split(",") || [];

        if (!(w.indexOf(id) === w.length - 1 && dataId)) {
          this.entryNextAgent("timer");
        } else {
          console.log("当前已显示工作流最后一步的结果页...");
        }
        this.isWatching = false;
      });
    },
    setupWorkflow: function () {
      let w = WebTool.urlQuery(location.href, "workflow");
      let dataId = WebTool.urlQuery(location.href, "dataId");
      if (!w) {
        return false;
      }
      let arr = [];
      try {
        arr = JSON.parse(w);
      } catch (e) {
        arr = w.split(",");
      }
      let id =
        this.documentMeta.documentId || WebTool.urlQuery(location.href, "id");
      let index = arr.indexOf(id);
      this.currentIdInput = arr[index + 1] || "";
      if (!dataId) {
        this.watchTaskResult();
      }
      webCpu.mitt.on("accountDataModified", (value) => {
        if (!this.isWatching) {
          aigcInterface.getResultByVersion(value, (item) => {
            if (item && item._id && item._id !== dataId) {
              this.entryResultItem(item.documentId, item._id, "mitt");
            }
          });
        }
      });
    },
    triggerFileInput: function (e) {
      e = e || window.event;
      e.stopPropagation();
      e.preventDefault();
      this.$refs.hiddenFileInput.click();
    },
    setAppImage(newBase64) {
      this.setDocumentAttribute(
        {
          key: "image",
          value: newBase64,
        },
        (rData) => {
          this.currentSettings.appImage = newBase64;
          this.$message({
            type: "success",
            message: "应用截图已上传成功！",
          });
        }
      );
    },
    onFileSelected(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (e) => {
        let image = e.target.result;
        if (image.length > 100 * 1024) {
          WebTool.compressAndResizeBase64(image, 400, 400, 1).then((base64) => {
            this.setAppImage(base64);
          });
        } else {
          this.setAppImage(image);
        }
      };
      reader.readAsDataURL(file);
    },
    downloadApp() {
      let documentId = WebTool.urlQuery(location.href, "id");
      this.isDownloading = true;
      WebTool.downloadApp(documentId, () => {
        this.isDownloading = false;
      });
    },
    showDialogLoading(text) {
      text = text || "正在打开，请稍候…";
      // 复用同一个 loading 实例只更新文案，避免连续打开时旧遮罩尚未关闭导致新遮罩不显示。
      if (this._dialogLoading) {
        if (typeof this._dialogLoading.setText === "function") {
          this._dialogLoading.setText(text);
          this.resetDialogLoadingTimer();
          return this._dialogLoading;
        }
        this.hideDialogLoading();
      }
      if (typeof this.$loading !== "function") {
        return null;
      }
      this._dialogLoading = this.$loading({
        lock: true,
        text: text,
        background: "rgba(255, 255, 255, 0.7)",
      });
      this.resetDialogLoadingTimer();
      return this._dialogLoading;
    },
    resetDialogLoadingTimer() {
      if (this._dialogLoadingTimer) {
        clearTimeout(this._dialogLoadingTimer);
      }
      // 网络异常或接口未回调时兜底解除遮罩，避免页面被锁死。
      this._dialogLoadingTimer = setTimeout(() => {
        this.hideDialogLoading();
        this.$message({
          type: "warning",
          message: "对话框加载超时，请稍后重试。",
        });
      }, 15000);
    },
    hideDialogLoading() {
      if (this._dialogLoadingTimer) {
        clearTimeout(this._dialogLoadingTimer);
        this._dialogLoadingTimer = null;
      }
      if (!this._dialogLoading) {
        return;
      }
      try {
        this._dialogLoading.close();
      } catch (e) { }
      this._dialogLoading = null;
    },
    // 打开基于模板的编辑类对话框：先显示加载提示，模板与对话框就绪后再关闭。
    openAgentDialog(appId, content, params, loadingText) {
      params = params || {};
      const notifyError = (e) => {
        if (typeof params.onError !== "function") return;
        try {
          params.onError(e);
        } catch (err) {
          console.error("openAgentDialog onError error: ", err);
        }
      };
      this.showDialogLoading(loadingText);

      const openDialog = (dd) => {
        try {
          if (!dd || !dd.code) {
            throw new Error("编辑器模板内容为空");
          }
          let app = {
            className: "ElementVueItem",
            task: {
              template: dd.code,
              style: {},
              data: {
                content: {
                  isSolo: true,
                  inputText: params.inputText,
                },
                accountData: content || {},
              },
            },
          };
          // 应用真正渲染完成后回调，供需要在挂载后继续动作的流程使用。
          const notifyReady = () => {
            if (typeof params.onReady !== "function") return;
            try {
              params.onReady(app.task.vueItem, app);
            } catch (e) {
              console.error("openAgentDialog onReady error: ", e);
            }
          };
          let elem = params.elem || document.body;

          if (params.type !== "dialog") {
            if (typeof params.onReady === "function") {
              webCpu.updateView(elem, app, notifyReady);
            } else {
              webCpu.updateView(elem, app);
            }
            this.hideDialogLoading();
            return;
          }

          const dialogOptions = {
            title: params.title || dd.title || "编辑中",
            titleStyle: {
              background: "var(--el-color-primary-light-9)",
              color: "var(--el-color-primary)",
            },
            closeType: "back",
            dialogName: "agentEditorDialog",
            menu: params.noMenu
              ? []
              : [
                  {
                    label: "确认",
                    action: () => {
                      let accountData = app.card.task.vueItem.accountData;
                      if (typeof params.callback === "function") {
                        params.callback(accountData);
                      }
                    },
                  },
                ],
          };
          if (typeof params.onReady === "function") {
            // renderCardDialog 会在内容渲染完成后调用这个回调。
            dialogOptions.callback = notifyReady;
          }
          webCpu.CardItem.renderCardDialog(
            elem,
            app,
            dialogOptions,
            params.style || {
              width: "100%",
              height: "100%",
            }
          );
          // renderCardDialog 已同步创建遮罩，此时关闭加载提示不会出现白屏空档。
          this.hideDialogLoading();
        } catch (e) {
          console.error("openAgentDialog error: ", e);
          notifyError(e);
          this.hideDialogLoading();
          this.$message({
            type: "warning",
            message: "编辑器加载失败，请稍后重试。",
          });
        }
      };

      try {
        aigcInterface.getAgentCode(appId, openDialog, () => {
          notifyError(new Error("编辑器加载失败"));
          this.hideDialogLoading();
          this.$message({
            type: "warning",
            message: "编辑器加载失败，请稍后重试。",
          });
        });
      } catch (e) {
        notifyError(e);
        this.hideDialogLoading();
        this.$message({
          type: "warning",
          message: "编辑器加载失败，请稍后重试。",
        });
      }
    },
    getPosterSource() {
      const params = WebTool.urlQuery(location.href);
      params.solo = true;
      let url = WebTool.attachParams(
        location.origin + location.pathname,
        params
      );

      const vueItem = webCpu.currentVueItem || {};
      const versionList = vueItem.versionList || [];
      const dataItem = versionList[vueItem.currentVersionIndex || 0] || {};
      // 优先使用当前版本记录；查看他人作品时 versionList 为空，回退到页面参数。
      const dataId = dataItem._id || params.dataId;
      const documentId = dataItem.documentId || params.id;

      // 生成结果页展示的是单条 AI 生成结果，应用页展示的是可反复使用的 AI 应用。
      // 两者在海报里的语义不同，提示词需要显式区分，避免把结果作品描述成应用。
      const resultData = vueItem.accountData || {};
      const isGeneratedResult = !!(resultData.title || resultData.name);
      const config = isGeneratedResult ? resultData : this.content || {};

      if (isGeneratedResult && documentId && dataId) {
        url = WebTool.attachParams(location.origin + location.pathname, {
          id: documentId,
          dataId: dataId,
          dataView: true,
          solo: true,
        });
      }

      return {
        isGeneratedResult,
        title: String(config.title || config.name || "").trim(),
        description: String(
          config.introduce || config.description || ""
        ).trim(),
        url,
        author: localStorage.userName || "匿名",
        contentLabel: isGeneratedResult ? "AI 生成的结果作品" : "AI 应用",
        contentHint: isGeneratedResult
          ? "某次生成的结果成品，不是应用本身"
          : "可反复使用的生成工具",
        subject: isGeneratedResult
          ? "这件 AI 生成的结果作品"
          : "这个 AI 应用",
        titleLabel: isGeneratedResult ? "作品标题" : "应用名称",
        descLabel: isGeneratedResult ? "作品描述" : "应用简介",
        linkLabel: isGeneratedResult ? "作品链接" : "应用链接",
      };
    },
    buildPosterPrompt(source) {
      const info = source || this.getPosterSource();
      // 提示词只描述内容本身，不自动附带热度、阅览量等统计数据。
      // “工具”（AI 应用）与“作品”（AI 生成的结果）使用各自的口径。
      return [
        info.isGeneratedResult
          ? `请为下面${info.subject}设计一张 3:4 分享海报（海报中不要显示比例）。`
          : `请为下面${info.subject}设计一张 3:4 展示海报（海报中不要显示比例）。`,
        info.isGeneratedResult
          ? "这张海报用于分享一次生成的结果成品（不是应用本身）：请以作品标题为第一眼焦点，从作品描述中提炼最值得看的内容。"
          : "这张海报用于介绍一个可反复使用的 AI 工具：请以应用名称为第一眼焦点，用应用简介说清它能帮人做什么。",
        `内容类型:\t${info.contentLabel}（${info.contentHint}）`,
        `${info.titleLabel}:\t${info.title}`,
        `${info.descLabel}:\t${info.description}`,
        `作者:\t${info.author}`,
        `${info.linkLabel}(二维码显示):\t${info.url}`,
      ];
    },
    aigcPosterDialog() {
      if (this.posterConfirm.visible) return;
      const source = this.getPosterSource();
      this.posterConfirm = {
        visible: true,
        lead: `将根据当前 ${source.contentLabel}${
          source.title ? `《${source.title}》` : ""
        }生成一张 3:4 展示海报。`,
        fieldsLabel: `${source.titleLabel}、${source.descLabel}、${source.linkLabel}`,
      };
    },
    clearPosterAgentInput() {
      try {
        sessionStorage.removeItem("agentInput");
      } catch (e) {}
    },
    confirmPosterGenerate() {
      if (!this.posterConfirm.visible) return;
      const source = this.getPosterSource();
      const lines = this.buildPosterPrompt(source);
      try {
        // 确认后才写入描述；海报器挂载时会读取它并自动填入输入框。
        sessionStorage.agentInput = lines.join("\n");
      } catch (e) {
        console.warn("写入海报描述失败: ", e);
      }
      this.posterConfirm.visible = false;

      this.openAgentDialog(
        webCpu.appConfig.aigcPosterApp,
        "",
        {
          title: this.$t("aigcPoster"),
          type: "dialog",
          noMenu: true,
          onReady: (vueItem) => this.autoStartPosterGeneration(vueItem),
          onError: () => this.clearPosterAgentInput(),
        },
        "正在准备海报生成器，请稍候…"
      );
    },
    autoStartPosterGeneration(vueItem) {
      if (!vueItem) return;
      // 海报器挂载后会读取 sessionStorage.agentInput 填入描述；
      // 等描述确实写进输入框后，再触发与手动点击“立即生成”相同的链路。
      const tryGenerate = (attempt) => {
        // 页面 URL 自带 auto 参数时，海报器挂载后会自行开始生成，避免重复扣费。
        if (vueItem.loading || vueItem.isStreaming || vueItem.step === 1) {
          this.clearPosterAgentInput();
          return;
        }
        if (!vueItem.content || !vueItem.content.inputText) {
          if (attempt < 40) {
            setTimeout(() => tryGenerate(attempt + 1), 50);
          } else {
            this.clearPosterAgentInput();
            this.$message({
              type: "warning",
              message: "海报描述未能自动填入，请检查后重试。",
            });
          }
          return;
        }
        // 描述已填入海报器：清空这份一次性输入，避免后续操作复用旧描述。
        this.clearPosterAgentInput();
        if (typeof vueItem.handleGenerate === "function") {
          vueItem.handleGenerate();
        }
      };
      tryGenerate(0);
    },
    openPromptEditor(mdString, card) {
      let id =
        this.documentMeta.documentId || WebTool.urlQuery(location.href, "id");
      this.showDialogLoading("正在读取提示词，请稍候…");
      aigcInterface.getAgentPrompt(id).then((prompt) => {
        prompt = !prompt || prompt === "-" ? "# role \n 待定" : prompt;
        this._openPromptEditor(prompt, card);
      }).catch((e) => {
        console.error("读取提示词失败: ", e);
        this.hideDialogLoading();
        this.$message({
          type: "warning",
          message: "提示词读取失败，请稍后重试。",
        });
      });
    },
    _openPromptEditor(mdString, card) {
      let json = WebTool.markdownToObject(mdString);
      this.openAgentDialog(
        webCpu.appConfig.promptEditor,
        json,
        {
          title: this.$t("editPrompt"),
          type: "dialog",
          callback: (tData) => {
            webCpu.currentPrompt = WebTool.objectToMarkdown(tData);
            webCpu.CardItem.dismissMask(document.body);
            this.setDocumentAttribute(
              {
                key: "prompt",
                value: webCpu.currentPrompt,
              },
              (tData) => {
                if (tData.ret === 0) {
                  this.$message({
                    type: "success",
                    message: "提示词修改成功。",
                  });
                  location.reload();
                }
              }
            );
          },
        },
        "正在打开提示词编辑器，请稍候…"
      );
    },
    init() {
      // 初始化方法，未来可扩展
      let storedSettings = {};
      try {
        storedSettings =
          JSON.parse(localStorage.currentSettings || "{}") || {};
      } catch (e) {
        storedSettings = {};
      }
      if (
        !storedSettings ||
        typeof storedSettings !== "object" ||
        Array.isArray(storedSettings)
      ) {
        storedSettings = {};
      }
      this.currentSettings = Object.assign(
        { publishStatus: false },
        storedSettings
      );
      this.mountPreviewApp();
      let userInfo = JSON.parse(localStorage.userInfo || "{}");

      if (userInfo.role && userInfo.role.indexOf("partner") !== -1) {
        this.isPartner = true;
      } else {
        this.isPartner = false;
      }
    },
    mountPreviewApp() {
      if (this._previewMounted || !this.accessAllowed) return;
      this._previewMounted = true;
      try {
        this.updateAppItem();
      } catch (e) {
        this._previewMounted = false;
        this.changeDescription = "请修复异常: " + e;
      }
    },
    updateAppItem(flag) {
      let elem = this.$refs.appContentItem;
      let app = JSON.parse(JSON.stringify(this.appItem));
      if (!flag) {
        const { template, nodeMap } = this.instrumentTemplate(
          this.content.code
        );
        this.runtimeTemplate = template;
        this.content.code = template;
        this.nodeMap = nodeMap;
      }
      app.task.template = this.content.code;
      app.task.data.accountData = this.accountData || {};
      app.task.data.content = app.task.data.content || {};
      app.task.data.content.isSolo = this.content.isSolo;
      webCpu.updateView(elem, app, (c, d, t) => {
        console.log("webCpu.currentCard: ", webCpu.currentCard);
        webCpu.currentVueItem = app.task.vueItem;
        // 生成的应用已经挂载到页面，隐藏入口页的首屏加载动画。
        if (
          window.__twBootLoader &&
          typeof window.__twBootLoader.dismiss === "function"
        ) {
          this.$nextTick(() => {
            window.__twBootLoader.dismiss();
          });
        }
      });
      this.currentItem = app;
    },
    updateAppImage() {
      let elem = $(this.$refs.appContainerArea).find(
        ".el-card>.el-card__body"
      )[0];
      WebTool.transformImage(elem, "appImage", "jpg", {}, (img) => {
        WebTool.compressAndResizeBase64(img.src, 1000, 1000, 1).then(
          (newBase64) => {
            console.log(
              "压缩后Base64大小(KB):",
              Math.round(newBase64.length / 1024)
            );
            this.setAppImage(newBase64);
          }
        );
      });
    },
    downloadAppImage() {
      let elem = $(this.$refs.appContainerArea).find(
        ".el-card>.el-card__body"
      )[0];
      WebTool.transformImage(elem, "appImage", "jpg", {
        download: true,
      });
    },
    setDocumentAttribute(attr, callback, errorCallback) {
      attr = attr || {};
      attr.table = "pptItem";
      attr.cKey = "documentId";
      attr.documentId =
        WebTool.urlQuery(location.href, "id") ||
        attr.documentId ||
        this.documentMeta.documentId;
      let _self = this;
      this.adapter.setDocumentAttribute(attr, function (tData) {
        if (tData.ret === 0) {
          if (typeof callback === "function") {
            callback(tData);
          }
        } else {
          _self.$message({
            type: "warning",
            message: _self.$t("operationFailedTips"),
          });
          if (typeof errorCallback === "function") {
            errorCallback(tData);
          }
        }
      });
    },
    instrumentTemplate(raw) {
      const len = raw.length;
      let i = 0;
      let templateCount = 0; // 记录遇到了第几个顶层 template
      let isInTemplate = false; // 当前是否在第一个 template 内部

      // 1. 预扫描已有 ID 逻辑保持不变
      let maxId = 0;
      raw.replace(/data-edit-id\s*=\s*"(\d+)"/g, (_, n) => {
        const v = parseInt(n, 10);
        if (!isNaN(v) && v > maxId) maxId = v;
      });
      let id = maxId + 1;

      const nodeMap = {};
      const out = [];

      function buildTag({
        tagName,
        rawAttrs = "",
        selfClose = false,
        editId = null,
      }) {
        let attrs = rawAttrs.trim();
        if (attrs) {
          attrs = attrs.startsWith(" ") ? attrs : " " + attrs;
        }
        // 仅在明确传入 editId 时添加属性
        if (editId != null && !/data-edit-id\s*=/.test(attrs)) {
          attrs += ` data-edit-id="${editId}"`;
        }
        return `<${tagName}${attrs}${selfClose ? " /" : ""}>`;
      }

      while (i < len) {
        const ch = raw[i];

        if (ch !== "<") {
          out.push(ch);
          i++;
          continue;
        }

        // --- 处理闭合标签 </xxx> ---
        if (raw[i + 1] === "/") {
          let j = i + 2;
          const nameStart = j;
          while (j < len && /[A-Za-z0-9\-_]/.test(raw[j])) j++;
          const tagName = raw.slice(nameStart, j).toLowerCase();
          while (j < len && raw[j] !== ">") j++;

          if (tagName === "template" && templateCount === 1) {
            isInTemplate = false; // 退出第一个 template 块
          }

          out.push(raw.slice(i, j + 1));
          i = j + 1;
          continue;
        }

        // --- 处理注释 ---
        if (raw.startsWith("!--", i + 1)) {
          const end = raw.indexOf("-->", i + 3);
          const move = end !== -1 ? end + 3 : i + 1;
          out.push(raw.slice(i, move));
          i = move;
          continue;
        }

        // --- 处理起始标签 <xxx ---
        let j = i + 1;
        while (j < len && /\s/.test(raw[j])) j++;
        const nameStart = j;
        while (j < len && /[A-Za-z0-9\-_]/.test(raw[j])) j++;
        const tagName = raw.slice(nameStart, j);
        const lowerName = tagName.toLowerCase();

        if (!tagName) {
          out.push("<");
          i++;
          continue;
        }

        // 跳过 script/style 及其内部
        if (lowerName === "script" || lowerName === "style") {
          const endTag = `</${lowerName}>`;
          const endIndex = raw.indexOf(endTag, j);
          const move = endIndex !== -1 ? endIndex + endTag.length : len;
          out.push(raw.slice(i, move));
          i = move;
          continue;
        }

        // 扫描属性
        let k = j;
        let inSingle = false,
          inDouble = false,
          braceDepth = 0;
        while (k < len) {
          const c = raw[k];
          if (!inDouble && c === "'") inSingle = !inSingle;
          else if (!inSingle && c === '"') inDouble = !inDouble;
          else if (!inSingle && !inDouble) {
            if (raw.startsWith("{{", k)) {
              braceDepth++;
              k++;
            } else if (raw.startsWith("}}", k)) {
              braceDepth--;
              k++;
            } else if (
              braceDepth === 0 &&
              (c === ">" || (c === "/" && raw[k + 1] === ">"))
            )
              break;
          }
          k++;
        }

        const isSelfClose = raw[k] === "/";
        const rawAttrs = raw.slice(j, k);

        // --- 核心逻辑判断 ---
        let currentEditId = null;

        if (lowerName === "template") {
          // 顶层 template 标签本身：计数但不加 ID
          templateCount++;
          if (templateCount === 1) {
            isInTemplate = !isSelfClose; // 如果是自闭合 <template /> 则不算进入内部
          }
        } else if (isInTemplate && templateCount === 1) {
          // 只有在第一个 template 内部的标签才加 ID
          currentEditId = id++;
          nodeMap[currentEditId] = {
            tag: tagName,
          };
        }

        out.push(
          buildTag({
            tagName,
            rawAttrs,
            selfClose: isSelfClose,
            editId: currentEditId,
          })
        );

        i = k + (isSelfClose ? 2 : 1);
      }

      return {
        template: out.join(""),
        nodeMap,
      };
    },
    handleTitleChange(e) {
      let elem = e.currentTarget;
      this.content.title = elem.innerText.trim();
      this.saveContent();
    },
    handleIntroduceChange(e) {
      let elem = e.currentTarget;
      this.content.introduce = elem.innerText.trim();
      this.saveContent();
    },
    handleIconChange(e) {
      let elem = e.currentTarget;
      this.content.icon = elem.innerText.trim();
      this.saveContent();
    },
    handleTagsChange(e) {
      let elem = e.currentTarget;
      let tags = elem.innerText.split(",");
      tags = tags.map((item) => {
        return item.trim();
      });
      this.content.tags = tags;
      this.setDocumentAttribute(
        {
          key: "tags",
          value: tags,
        },
        (rData) => {
          this.$message({
            type: "success",
            message: "标签更新成功！",
          });
        }
      );
    },
    handleGradesChange(v) {
      if (!v) {
        return false;
      }
      this.setDocumentAttribute(
        {
          key: "grades",
          value: v,
        },
        (rData) => {
          this.$message({
            type: "success",
            message: "受众群体更新成功！",
          });
        }
      );
    },
    handleTypeChange(v) {
      if (!v) {
        return false;
      }
      this.content.type = v.trim();
      this.setDocumentAttribute(
        {
          key: "type",
          value: v,
        },
        (rData) => {
          this.$message({
            type: "success",
            message: "类型更新成功！",
          });
        }
      );
    },
    handleCategoryChange(e) {
      let elem = e.currentTarget;
      this.content.category = elem.innerText.trim();
      this.setDocumentAttribute(
        {
          key: "category",
          value: this.content.category,
        },
        (rData) => {
          this.$message({
            type: "success",
            message: "所属科目更新成功！",
          });
        }
      );
    },
    handleAuthorChange(e) {
      let elem = e.currentTarget;
      this.currentSettings.creator = elem.innerText.trim();
      this.setDocumentAttribute(
        {
          key: "creator",
          value: this.currentSettings.creator,
        },
        (rData) => {
          this.$message({
            type: "success",
            message: "创作者名称更新成功！",
          });
        }
      );
    },
    updateLatestVersion(type) {
      let dsl = webCpu.getDslObj(this.content.code);
      let data = dsl.data();
      type = type || "text";
      let id = WebTool.urlQuery(location.href, "id");
      aigcInterface.adapter.getAppTemplate(
        {},
        (code) => {
          let opList = {
            ops: [
              {
                op: "js.data.update",
                path: "title",
                value: data.title,
              },
              {
                op: "js.data.update",
                path: "introduce",
                value: data.introduce,
              },
              {
                op: "js.data.update",
                path: "query",
                raw: true,
                value: `{
                documentId: "${id}"
              }`,
              },
              {
                op: "js.data.update",
                path: "inputPlaceholder",
                value: data.inputPlaceholder,
              },
              {
                op: "js.data.update",
                path: "icon",
                value: data.icon,
              },
              {
                op: "js.data.update",
                path: "exampleList",
                raw: true,
                value: JSON.stringify(data.exampleList),
              },
              {
                op: "js.data.update",
                path: "currentAppItem",
                raw: true,
                value: JSON.stringify(data.currentAppItem),
              },
            ],
          };

          const result = VueSfcEditorPlugin.applyWithResult(code, opList);

          this.content.code = result.code;
          this.currentCode = result.code;

          this.updateAppItem();

          this.saveContent();
        },
        {
          url:
            webCpu.appConfig.templateMap[type] ||
            webCpu.appConfig.templateMap["text"],
        }
      );
    },
    dismissLoadingTips() {
      if (
        this.currentItem.card &&
        this.currentItem.card.task &&
        this.currentItem.card.task.vueItem
      ) {
        let item = this.currentItem.card.task.vueItem;
        item.loading = false;
      }
    },
    openConfigDialog() {
      this.configDialog.value = this.configDialog.value || {};
      let code = this.content.code;
      try {
        let dsl = webCpu.getDslObj(code);
        if (dsl && typeof dsl.data === "function") {
          let d = dsl.data();
          d.query = d.query || {};
          this.configDialog.value.apiName =
            this.configDialog.value.apiName || this.content.apiName || "";
          this.configDialog.value.model =
            this.configDialog.value.model || this.content.model || "";
          if (d.query.apiName === "custom") {
            this.configDialog.value.url = d.query.url;
            this.configDialog.value.apiKey = d.query.apiKey;
            this.configDialog.value.apiSecret = d.query.apiSecret;
            this.configDialog.value.inputPrice = d.query.inputPrice || 1000;
            this.configDialog.value.outputPrice = d.query.outputPrice || 1000;
          } else if (this.configDialog.value.model) {
            let item =
              this.configDialog.formData.priceMap[
                this.configDialog.value.model
              ] || {};
            this.configDialog.value.apiName = item.from || "国内";
          }
        }
      } catch (e) {}
      this.configDialog.visible = true;
    },
    confirmSelected() {
      let formData = this.configDialog.formData || {};
      let priceMap = formData.priceMap || {};
      let modelMap = formData.modelMap || {};
      let value = this.configDialog.value || {};
      let isCustom = value.apiName === "custom";

      // 旧 query 里可能带着弹窗不展示的参数（如自定义算力的 appId），
      // 先取出来，避免重写 query 时被覆盖丢失。
      let oldQuery = {};
      try {
        let dsl = webCpu.getDslObj(this.content.code);
        if (dsl && typeof dsl.data === "function") {
          oldQuery = dsl.data().query || {};
        }
      } catch (e) {}

      if (value.apiName && !isCustom) {
        delete value.apiKey;
        delete value.url;
        delete value.apiSecret;
        delete value.appId;
        value.model =
          value.model ||
          ((modelMap[value.apiName] || [])[0] || {}).value ||
          this.defaultModel;
      }

      if (isCustom) {
        if (!value.appId && oldQuery.appId) {
          value.appId = oldQuery.appId;
        }
      } else if (value.model && priceMap[value.model]) {
        // 非自定义算力按模型反查真正的网关供应商，
        // 不要把「国外 / 国内」这种分组名写进文档。
        value.apiName = priceMap[value.model].apiName || value.apiName;
      }

      let documentId =
        WebTool.urlQuery(location.href, "id") ||
        this.documentMeta.documentId ||
        "";
      value.documentId = documentId;

      // 内容保存时，文档的 apiName / model 取的是 documentMeta 里的值，
      // 这里先同步成新值，避免保存链路用旧值把刚改好的算力参数覆盖回去。
      this.documentMeta.apiName = value.apiName || "";
      this.documentMeta.model = value.model || "";
      this.content.apiName = value.apiName || "";
      this.content.model = value.model || "";

      // 算力参数以文档记录（pptItem）为准，直接通过 setDocumentAttribute 写入，
      // 不走内容保存链路，避免保存失败时参数被旧值覆盖。
      let attrs = [];
      if (value.apiName) {
        attrs.push({ key: "apiName", value: value.apiName });
      }
      if (value.model) {
        attrs.push({ key: "model", value: value.model });
      }
      if (isCustom) {
        attrs = attrs.concat([
          { key: "platformUrl", value: value.url || "" },
          { key: "apiKey", value: value.apiKey || "" },
          { key: "apiSecret", value: value.apiSecret || "" },
          { key: "inputPrice", value: Number(value.inputPrice) || 1000 },
          { key: "outputPrice", value: Number(value.outputPrice) || 1000 },
        ]);
      }

      let finish = () => {
        // 参数已经写进文档，内容保存失败也不影响算力配置生效。
        try {
          this.saveContent();
        } catch (e) {
          console.error("保存应用内容失败：", e);
        }
        this.configDialog.visible = false;
        this.$message({
          type: "success",
          message: "AI 模型接入成功",
        });
      };

      if (!documentId) {
        // 文档还没生成时只能靠内容保存回写参数。
        finish();
        return;
      }

      let saveAttr = (index) => {
        if (index >= attrs.length) {
          finish();
          return;
        }
        this.setDocumentAttribute(attrs[index], () => {
          saveAttr(index + 1);
        });
      };
      saveAttr(0);
    },
    handleChangeConfig(item) {
      if (item.prop === "apiName") {
        this.configDialog.value.model = "";
      }
    },
    handlePublishStatusChange(v) {
      this.setDocumentAttribute(
        {
          key: "publishStatus",
          value: v,
          timeKey: "publishTime",
          documentId: this.documentMeta.documentId,
        },
        (tData) => {
          if (tData.ret === 0) {
            this.currentSettings.publishTime = tData.data.publishTime;
            this.$message({
              type: "success",
              message: webCpu.messages[lang].publishStatusTips,
            });
          } else {
            this.currentSettings.publishStatus =
              !this.currentSettings.publishStatus;
          }
        }
      );
    },
    handleTaxChange(v, older) {
      let taxRate = Number(v);
      if (!taxRate && taxRate !== 0) {
        this.currentSettings.taxRate = 0;
        this.$message({
          type: "warning",
          message: webCpu.messages[lang].priceErrorTips,
        });
      }
      if (taxRate < 0) {
        taxRate = 0;
        this.$message({
          type: "warning",
          message: webCpu.messages[lang].marginErrorTips1 || "-",
        });
      }

      this.currentSettings.taxRate = taxRate || 0;
      this.setDocumentAttribute(
        {
          key: "taxRate",
          value: this.currentSettings.taxRate,
        },
        (tData) => {
          if (tData.ret === 0) {
            this.$message({
              type: "success",
              message: webCpu.messages[lang].marginSuccessTips,
            });
          } else {
          }
        }
      );
    },
    saveContent(command, flag) {
      if (!localStorage.folderName) {
        this.$message({
          type: "warning",
          message: this.$t("loginTips"),
        });
        dialogMap.openLoginDialog(document.body);
        return false;
      }
      command = command || "saveContent";
      let content = JSON.parse(JSON.stringify(this.content));
      delete content.isSolo;
      let params = {
        app: this.currentApp,
        documentMeta: this.documentMeta,
        content: [
          {
            content: content,
          },
        ],
        copy: flag,
      };
      if (flag) {
        this.isCopying = true;
        delete params.documentMeta.documentId;
      }
      console.log("copy command params: ", params);
      webCpu.mitt.emit(command, params);
    },
    // 新建入口：Agent 打开 agent.html，Skill 打开 skill.html，
    // 并带上当前容器（agent）与对应的应用配置名（appName）
    createNewApp(type) {
      const isAgent = type === "agent";
      const params = {};
      let folderName =
        (this.currentApp &&
          this.currentApp.publishInfo &&
          this.currentApp.publishInfo.folderName) ||
        (webCpu.appConfig &&
          webCpu.appConfig.publishInfo &&
          webCpu.appConfig.publishInfo.folderName);
      if (folderName) params.agent = folderName;
      // 当前配置与目标入口类型一致时沿用（自定义 Skill 也能继续用它新建），否则回落到该类型的默认配置
      let appName = this.currentAppName;
      if (!appName || isAgent !== /agent/i.test(appName)) {
        appName = isAgent ? "agentGenerator" : "appGenerator";
      }
      params.appName = appName;
      const target = isAgent ? "/agent.html" : "/skill.html";
      location.href = WebTool.attachParams(location.origin + target, params);
    },
    backHome() {
      let params = WebTool._urlQuery(location.href);
      delete params.id;
      if (
        this.currentApp &&
        this.currentApp.publishInfo &&
        this.currentApp.publishInfo.folderName
      ) {
        params.agent = this.currentApp.publishInfo.folderName;
        params.appName = this.currentApp.name;
      }
      let url = location.origin + location.pathname;
      url = WebTool.attachParams(url, params);
      location.href = url;
    },
    previewAppStr(appStr, card, menu) {
      let app = {
        className: "ElementVueItem",
        task: {
          template: appStr,
          style: {
            width: "100%",
            height: "100%",
            border: "solid 1px #ddd",
            borderRadius: "5px",
            padding: "10px 20px",
            boxShadow: "2px 2px 2px #333",
            overflow: "auto",
          },
        },
      };
      let param = {
        appDsl: app,
        callback: function (c) {
          webCpu.previewAppData(c, this.appDsl, "appData");
        },
        titleStyle: {
          background: "var(--el-color-primary-light-9)",
          color: "var(--el-color-primary)",
        },
        menu: menu,
        closeType: "back",
      };
      webCpu.CardItem.htmlDialog(
        card,
        webCpu.messages[lang].confirmPreview,
        "",
        param,
        {
          width: "100%",
        }
      );
    },
    editLoadingCode() {
      if (
        webCpu.currentVueItem &&
        webCpu.currentVueItem.loadingProgressApp &&
        webCpu.currentVueItem.loadingProgressApp.task &&
        webCpu.currentVueItem.loadingProgressApp.task.template
      ) {
        let vueUrl = webCpu.currentVueItem.loadingProgressApp.task.template;
        aigcInterface.renderAgentApp(
          webCpu.appConfig.vueCodeEditor,
          {
            vueUrl: vueUrl,
          },
          {
            type: "dialog",
            title: this.$t("editLoadingApp"),
            callback: (content) => {
              let tCode = content.code;
              dataUrl = WebTool.stringToDataURL(tCode);
              let opList = {
                ops: [
                  {
                    op: "js.data.update",
                    path: "loadingProgressApp",
                    raw: true,
                    value: `{
									className: "ElementVueItem",
									task: {
										template: "${dataUrl}"
									}
								}`,
                  },
                ],
              };
              const result = VueSfcEditorPlugin.applyWithResult(
                this.content.code,
                opList
              );

              this.content.code = result.code;
              this.currentCode = result.code;
              this.updateAppItem();
              webCpu.CardItem.dismissMask(document.body);
              this.saveContent();
            },
          }
        );
      } else {
        this.$message({
          type: "warning",
          message: "当前 Agent 没不支持有所属加载逻辑代码。",
        });
      }
    },
    editContentCode() {
      if (
        webCpu.currentVueItem &&
        webCpu.currentVueItem.currentAppItem &&
        webCpu.currentVueItem.currentAppItem.task &&
        webCpu.currentVueItem.currentAppItem.task.template
      ) {
        let dataUrl = webCpu.currentVueItem.currentAppItem.task.template;
        let code = WebTool.parseDataUrl(dataUrl);
        this.openAgentDialog(
          webCpu.appConfig.vueCodeEditor,
          {
            code: code,
          },
          {
            title: this.$t("editResultApp"),
            type: "dialog",
            callback: (content) => {
              let tCode = content.code;
              dataUrl = WebTool.stringToDataURL(tCode);
              let opList = {
                ops: [
                  {
                    op: "js.data.update",
                    path: "currentAppItem",
                    raw: true,
                    value: `{
									className: "ElementVueItem",
									task: {
										style: {
											overflow: "auto",
										},
										template: "${dataUrl}"
									}
								}`,
                  },
                ],
              };
              const result = VueSfcEditorPlugin.applyWithResult(
                this.content.code,
                opList
              );

              this.content.code = result.code;
              this.currentCode = result.code;
              this.updateAppItem();
              webCpu.CardItem.dismissMask(document.body);
              this.saveContent();
            },
          },
          "正在打开代码编辑器，请稍候…"
        );
      } else {
        this.$message({
          type: "warning",
          message: "当前 Agent 不支持修改所属内容结构代码。",
        });
      }
    },
    openCodeEditor(code, card) {
      code = code || this.content.code;
      card = card || document.body;
      let app = {
        className: "CodeEditor",
        dsl: {
          changeCallback: function (dd) {},
          data: code,
          options: {
            lineNumbers: true,
            value: "",
            mode: "vue",
          },
        },
      };
      let _self = this;
      let confirmCallback = function () {
        _self.content.code = app.card.task.data;
        _self.currentCode = app.card.task.data;
        _self.updateAppItem();
        webCpu.CardItem.dismissMask(document.body);
        _self.saveContent();
      };
      let previewApp = function () {
        let code = app.card.task.data;
        _self.previewAppStr(code, webCpu.cards.codeEditorDialog);
      };
      webCpu.CardItem.renderCardDialog(
        card,
        app,
        {
          title: this.$t("editCode"),
          titleStyle: {
            background: "var(--el-color-primary-light-9)",
            color: "var(--el-color-primary)",
          },
          closeType: "back",
          dialogName: "codeEditorDialog",
          menu: [
            {
              label: "预览",
              action: previewApp,
            },
            {
              label: "确认",
              action: confirmCallback,
            },
          ],
        },
        {
          width: "100%",
          height: "100%",
        }
      );
      this.dismissLoadingTips();
    },
    _openCodeEditor(code) {
      code = code || this.content.code;
      let dslData = webCpu.getDslData(code);
      let dataUrl = dslData.data().currentAppItem.task.template;
      let opList = {
        ops: [
          {
            op: "js.data.update",
            path: "currentAppItem",
            raw: true,
            value: `{}`,
          },
        ],
      };
      const result = VueSfcEditorPlugin.applyWithResult(code, opList);
      aigcInterface.renderAgentApp(
        webCpu.appConfig.vueCodeEditor,
        {
          code: result.code,
        },
        {
          callback: (content) => {
            let opList = {
              ops: [
                {
                  op: "js.data.update",
                  path: "currentAppItem",
                  raw: true,
                  value: `{
									className: "ElementVueItem",
									task: {
										style: {
											overflow: "auto",
										},
										template: "${dataUrl}"
									}
								}`,
                },
              ],
            };
            const result = VueSfcEditorPlugin.applyWithResult(
              content.code,
              opList
            );
            this.content.code = result.code;
            this.currentCode = result.code;
            this.updateAppItem();
            webCpu.CardItem.dismissMask(document.body);
            this.saveContent();
          },
          title: this.$t("editCode"),
          type: "dialog",
        }
      );
    },
    createKnowledgeItem() {
      return {
        id: "",
        name: "",
        description: "",
      };
    },
    openKnowledgesDialog() {
      this.content.knowledges = this.content.knowledges || [];
      if (!this.content.knowledges.length) {
        this.content.knowledges.push(this.createKnowledgeItem());
      }
      this.knowledgesDialog.visible = true;
    },
    addKnowledge() {
      this.content.knowledges.push(this.createKnowledgeItem());
    },
    removeKnowledge(index) {
      this.content.knowledges.splice(index, 1);
    },
    openKnowledgeIndex(kb) {
      const id = String((kb && kb.id) || "").trim();
      let url = `${location.origin}/agent.html?id=${webCpu.appConfig.knowledgeApp}`;
      if (id) {
        url += `&dataId=${id}`;
      }
      window.open(url, "_blank");
    },
    confirmKnowledges() {
      let list = this.content.knowledges || [];
      let knowledges = list
        .map((item) => {
          return {
            id: String(item.id || "").trim(),
            name: String(item.name || "").trim(),
            description: String(item.description || "").trim(),
          };
        })
        .filter((item) => {
          return item.id || item.name;
        });

      if (!knowledges.length) {
        this.$message({
          type: "warning",
          message: "请至少配置一个知识库",
        });
        return false;
      }

      let invalid = knowledges.some((item) => {
        return !item.id || !item.name;
      });
      if (invalid) {
        this.$message({
          type: "warning",
          message: "知识库的名称和 ID 不能为空",
        });
        return false;
      }

      this.content.knowledges = knowledges;
      this.setDocumentAttribute(
        {
          key: "knowledges",
          value: knowledges,
        },
        (tData) => {
          this.$message({
            type: "success",
            message: "可选知识库配置成功！",
          });
          this.knowledgesDialog.visible = false;
        }
      );
    },
  },
};
</script>

<style scoped>
/* ============================================
     DESIGN TOKENS — 白与空 · 原研哉设计规范
     ============================================ */
.appContainerArea {
  --muse-primary: #1a1a1e;
  --muse-primary-hover: #2b2b31;
  --muse-primary-active: #000000;
  --muse-primary-soft: rgba(26, 26, 30, 0.04);
  --muse-primary-ring: rgba(26, 26, 30, 0.16);

  --muse-bg: #fafafc;
  --muse-card: #f8f8fa;
  --muse-surface: #ffffff;

  --muse-text: #1a1a1e;
  --muse-text-secondary: #6e6e73;
  --muse-text-tertiary: #a5a5aa;

  --muse-border: #e7e7eb;
  --muse-border-strong: #9999a0;
  --muse-hover: rgba(26, 26, 30, 0.05);

  --glass-bg: #ffffff;
  --glass-shadow: 0 1px 2px rgba(20, 20, 30, 0.04),
    0 8px 24px rgba(20, 20, 30, 0.06);
  --glass-shadow-hover: 0 2px 4px rgba(20, 20, 30, 0.05),
    0 12px 32px rgba(20, 20, 30, 0.09);

  --radius-xs: 0px;
  --radius-sm: 0px;
  --radius-md: 0px;
  --radius-lg: 0px;
  --radius-xl: 0px;
  --radius-2xl: 0px;
  --radius-3xl: 0px;
  --radius-card: 0px;
  --radius-full: 2px;

  --duration-fast: 0.12s;
  --duration-base: 0.18s;
  --duration-slow: 0.28s;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);

  --font-system: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Arial, sans-serif;
}

.appContainerArea[data-theme="dark"] {
  --muse-primary: #1a1a1e;
  --muse-primary-hover: #3a3a40;
  --muse-primary-active: #000000;
  --muse-primary-soft: rgba(26, 26, 30, 0.1);
  --muse-primary-ring: rgba(26, 26, 30, 0.16);

  --muse-bg: #16161a;
  --muse-card: #1f1f24;
  --muse-surface: #2b2b31;

  --muse-text: #fafafc;
  --muse-text-secondary: #a5a5aa;
  --muse-text-tertiary: #6e6e73;

  --muse-border: rgba(250, 250, 252, 0.1);
  --muse-border-strong: rgba(250, 250, 252, 0.2);
  --muse-hover: rgba(250, 250, 252, 0.12);

  --glass-bg: rgba(26, 26, 30, 0.72);
  --glass-shadow: 0 1px 2px rgba(0, 0, 0, 0.5), 0 8px 24px rgba(0, 0, 0, 0.5);
  --glass-shadow-hover: 0 2px 4px rgba(0, 0, 0, 0.55),
    0 12px 32px rgba(0, 0, 0, 0.55);
}

/* 页面背景 — 纸白 + 细点纹理 */
.appContainerArea {
  position: relative;
  box-sizing: border-box;
  padding-top: 56px;
  font-family: var(--font-system);
  color: var(--muse-text);
  background-color: var(--muse-bg);

  background-size: auto, auto, 26px 26px;
}

.edit-mode-toggle {
  position: absolute;
  top: 10px;
  right: 12px;
  z-index: 1100;
}

/* 毛玻璃高亮层 */
.editor-highlight {
  position: absolute;
  z-index: 1000;
  pointer-events: none;
  border-radius: 4px;
  background: rgba(26, 26, 30, 0.02);
  backdrop-filter: blur(6px);
  border: 1px solid rgba(26, 26, 30, 0.1);
  box-shadow: 0 0 0 1px rgba(26, 26, 30, 0.2);
  transition: all 0.08s ease-out;
  cursor: pointer;
}

.buttonOptionArea {
  position: absolute;
  display: inline-block;
  right: 0px;
}

.componentInfoArea {
  position: absolute;
  display: inline-block;
  text-align: left;
  color: #999;
  font-size: 12px;
  left: 0px;
  top: 10px;
}

.publishStatusArea {
  display: inline-block;
  vertical-align: middle;
}

.titleItemAre {
  margin-right: 10px;
}

.publishStatusArea {
  margin-left: 5px;
  padding-left: 5px;
}

.publishStatusArea .el-switch {
  transform: scale(0.8);
  transform-origin: 0;
}

.appContainerArea > .el-card > .el-card__body {
  position: relative;
  width: 100%;
  height: 100%;
  padding: 0px !important;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* scale 需要 transform */
.tw-transform {
  transform: translate(var(--tw-translate-x), var(--tw-translate-y))
    rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y))
    scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y));
}

/* hover:tw-scale-105 */
.hover\:tw-scale-105:hover,
.hover\:tw-scale-101:hover {
  --tw-scale-x: 1.05;
  --tw-scale-y: 1.05;
  transform: translate(var(--tw-translate-x), var(--tw-translate-y))
    rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y))
    scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y));
}

.hover\:tw-scale-101:hover {
  --tw-scale-x: 1.01;
  --tw-scale-y: 1.01;
}

.editor-delete-btn-layer {
  position: absolute;
  width: 22px;
  height: 22px;
  background: #ff4d4f;
  color: white;
  font-size: 12px;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
  display: flex;
  top: 8px !important;
  right: 8px !important;
  cursor: pointer;
  z-index: 99999;
  /* 最高层，绝对能点击 */
  pointer-events: auto;
  box-shadow: 0 0 4px rgba(0, 0, 0, 0.25);
}

.editor-delete-btn-layer:hover {
  background: #ff7875;
}

.editor-highlight[type="appItem"] .editor-delete-btn-layer {
  display: flex;
}

.editor-remove-btn {
  display: inline-block;
  cursor: pointer;
  z-index: 99999;
  /* 最高层，绝对能点击 */
  pointer-events: auto;
}

.el-dropdown-menu {
  max-height: 500px;
}

.settingItem {
  display: block;
  position: relative;
  float: left;
  width: 100%;
  margin-bottom: 10px;
  text-align: left;
  font-size: 12px;
  height: auto;
  line-height: 30px;
}

.el-popper {
  max-height: 400px !important;
  overflow: auto !important;
}

.settingItem .el-select {
  width: calc(100% - 90px);
  display: inline-block;
  vertical-align: middle;
  float: right;
}

.settingItem .el-switch {
  transform: scale(0.9);
  transform-origin: 0px center;
}

.settingItem .publishTimeSpan {
  color: #999;
  transform: scale(0.9);
  transform-origin: 0px center;
  display: inline-block;
  vertical-align: middle;
}

.settingItem .settingSpan {
  float: left;
}

.settingItem .settingEditor .appImage .el-image {
  width: 100%;
  height: 80px;
  margin-top: 5px;
  background-color: #f3f3f5;
}

.settingItem .settingEditor {
  float: right;
  margin-top: 3px;
  width: 180px;
  text-align: right;
  display: inline-block;
}

.appContainerArea .el-card {
  border: none;
  box-shadow: none;
  border-radius: 0px;
}

.knowledges-dialog-body {
  max-height: 60vh;
  overflow-y: auto;
  padding-right: 4px;
}

.knowledge-item {
  border: 1px solid #e7e7eb;
  border-radius: 0px;
  padding: 12px;
  margin-bottom: 12px;
  background: #f8faf9;
}

.knowledge-item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.knowledge-item-title {
  font-size: 13px;
  font-weight: 600;
  color: #1a1a1e;
}

.knowledge-item .el-form-item {
  margin-bottom: 12px;
}

.knowledge-item .el-form-item:last-child {
  margin-bottom: 0;
}

.add-knowledge-btn {
  width: 100%;
}

/* hover:tw-shadow-lg */
.hover\:tw-shadow-lg:hover {
  --tw-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1),
    0 4px 6px -4px rgb(0 0 0 / 0.1);
  --tw-shadow-colored: 0 10px 15px -3px var(--tw-shadow-color),
    0 4px 6px -4px var(--tw-shadow-color);
  box-shadow: var(--tw-ring-offset-shadow, 0 0 #0000),
    var(--tw-ring-shadow, 0 0 #0000), var(--tw-shadow);
}

.tw-animate-fadeIn {
  animation: fadeIn 0.5s ease-out forwards;
}

/* ============================================
     白与空 统一 · 墨色控件与 Element Plus
     ============================================ */
.editor-highlight {
  border-color: rgba(26, 26, 30, 0.3) !important;
  box-shadow: 0 0 0 1px rgba(26, 26, 30, 0.3) !important;
  background: rgba(26, 26, 30, 0.03) !important;
}

.settingItem .settingEditor .appImage .el-image {
  background-color: var(--muse-card, #f8f8fa);
}

.knowledge-item {
  border: 1px solid var(--muse-border, #fafafc);
  background: var(--muse-surface, #ffffff);
  box-shadow: var(--glass-shadow, 0 8px 24px rgba(20, 20, 30, 0.06));
}

.knowledge-item-title {
  color: var(--muse-text, #1a1a1e);
}

/* Tailwind 蓝色工具类对齐墨色 */
.tw-text-blue-600,
.tw-text-blue-500 {
  color: #1a1a1e !important;
}

.tw-bg-blue-50 {
  background-color: #f3f3f5 !important;
}

.tw-bg-blue-500,
.tw-bg-blue-600 {
  background-color: #1a1a1e !important;
}

.tw-border-blue-200 {
  border-color: #e7e7eb !important;
}

/* ==========================================================================
   appEditor 页面框架与对话框精修
   --------------------------------------------------------------------------
   1. 顶部工具条与卡片拉开层级，工具条 32px 控件统一垂直居中
   2. 对话框去掉虚线框，统一 520/640 宽度、24px 标题与 44px 控件
   3. 表单、知识库卡片、底部按钮使用同一套留白与描边
   ========================================================================== */
.appContainerArea .componentInfoArea {
  left: 16px !important;
  top: 12px !important;
  display: flex !important;
  align-items: center;
  gap: 8px;
  color: #505a5f;
  font-size: 14px;
  line-height: 1;
}

.appContainerArea .componentInfoArea > span {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}

.appContainerArea .publishStatusArea {
  margin-left: 0 !important;
  padding-left: 0 !important;
  gap: 4px;
}

.appContainerArea .componentInfoArea .el-dropdown,
.appContainerArea .publishStatusArea > span {
  margin-left: 0 !important;
}

.appContainerArea .componentInfoArea .el-button {
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 0;
  color: #505a5f;
}

.appContainerArea .componentInfoArea .el-button:hover {
  background: #f3f2f1;
  color: #0b0c0c;
}

.appContainerArea .componentInfoArea .el-button:focus-visible {
  outline: 3px solid #ffdd00;
  outline-offset: 0;
}

/* --------------------------------------------------------------------------
   顶部组合输入框：图标 · 输入 · 打开 合并为一个 32px 细线控件
   1. 描边只由外层容器绘制，内部 el-input 完全透明、无阴影
   2. 左右两侧各 32px 定宽，右侧以发丝线分隔动作区
   3. hover 加深描边并提亮图标，focus-within 用 2px 墨线替代彩色光环
   -------------------------------------------------------------------------- */
.appContainerArea .entryNextAgent {
  display: inline-flex;
  align-items: center;
  margin-left: 0 !important;
}

/* 标题：与 32px 组合控件同高、共用中心线；过长时省略，不挤压输入框 */
.appContainerArea .appTitleArea {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: min(320px, 26vw);
  height: 32px;
  margin-right: 4px;
  color: var(--hara-ink, var(--muse-text));
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.appContainerArea .appTitleArea.is-clickable {
  cursor: pointer;
}

.appContainerArea .appTitleText {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  transition: opacity var(--duration-fast) var(--ease-out);
}

.appContainerArea .appTitleArea.is-clickable:hover .appTitleText {
  opacity: 0.72;
}

.appContainerArea .entryNextAgentCombo {
  /* 输入类控件的描边比卡片描边略深一档，深色主题下自动降为半透明亮线 */
  --combo-border: var(--hara-line-strong, #b1b4b6);
  --combo-border-hover: var(--hara-ink, var(--muse-text));
  display: inline-flex;
  align-items: stretch;
  box-sizing: border-box;
  height: 32px;
  overflow: hidden;
  border: 1px solid var(--combo-border);
  background: var(--hara-surface, var(--muse-surface));
  transition: border-color var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out);
}

.appContainerArea[data-theme="dark"] .entryNextAgentCombo {
  --combo-border: rgba(250, 250, 252, 0.22);
  --combo-border-hover: rgba(250, 250, 252, 0.55);
}

.appContainerArea .entryNextAgentCombo:hover {
  border-color: var(--combo-border-hover);
}

.appContainerArea .entryNextAgentCombo:focus-within {
  border-color: var(--hara-ink, var(--muse-text));
  box-shadow: 0 0 0 1px var(--hara-ink, var(--muse-text)) inset;
}

.appContainerArea .entryNextAgentIcon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 32px;
  width: 32px;
  color: var(--hara-secondary, var(--muse-text-secondary));
  cursor: text;
  transition: color var(--duration-base) var(--ease-out);
}

.appContainerArea .entryNextAgentCombo:hover .entryNextAgentIcon,
.appContainerArea .entryNextAgentCombo:focus-within .entryNextAgentIcon {
  color: var(--hara-ink, var(--muse-text));
}

.appContainerArea .entryNextAgentIcon svg {
  display: block;
  width: 14px;
  height: 14px;
}

/* 输入区：交给外层画描边，这里只保留文字与光标 */
.appContainerArea .entryNextAgentCombo .entryNextAgentField {
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
}

.appContainerArea .entryNextAgentCombo .entryNextAgentField .el-input__wrapper {
  padding: 0 8px 0 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  transition: none;
}

.appContainerArea
  .entryNextAgentCombo
  .entryNextAgentField
  .el-input__wrapper:hover,
.appContainerArea
  .entryNextAgentCombo
  .entryNextAgentField
  .el-input__wrapper.is-focus {
  box-shadow: none;
}

.appContainerArea .entryNextAgentCombo .entryNextAgentField .el-input__inner {
  color: var(--hara-ink, var(--muse-text));
  font-size: 13px;
  letter-spacing: 0.01em;
}

.appContainerArea
  .entryNextAgentCombo
  .entryNextAgentField
  .el-input__inner::placeholder {
  color: var(--hara-tertiary, var(--muse-text-tertiary));
}

.appContainerArea .entryNextAgentAction {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 32px;
  width: 32px;
  padding: 0;
  margin: 0;
  border: 0;
  border-left: 1px solid var(--hara-line, var(--muse-border));
  background: transparent;
  color: var(--hara-secondary, var(--muse-text-secondary));
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
  transition: background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}

.appContainerArea .entryNextAgentAction svg {
  display: block;
  width: 14px;
  height: 14px;
  transition: transform var(--duration-base) var(--ease-out);
}

.appContainerArea .entryNextAgentAction:hover {
  background: var(--hara-hover, var(--muse-hover));
  color: var(--hara-ink, var(--muse-text));
}

.appContainerArea .entryNextAgentCombo:hover .entryNextAgentAction svg {
  transform: translateX(1px);
}

.appContainerArea .entryNextAgentAction:focus-visible {
  outline: 2px solid var(--hara-ink, var(--muse-text));
  outline-offset: -3px;
}

.appContainerArea .buttonOptionArea {
  top: 12px !important;
  right: 16px !important;
  padding-right: 0 !important;
}

.appContainerArea .buttonOptionArea .el-button {
  height: 32px;
  padding: 0 12px;
  border-radius: 0;
  color: #1a1a1e;
  font-size: 14px;
}

.appContainerArea .buttonOptionArea .el-button:hover {
  background: #f3f2f1;
}

.appContainerArea .el-switch.is-checked .el-switch__core {
  border-color: #1a1a1e !important;
  background-color: #1a1a1e !important;
}

@media (max-width: 760px) {
  /* 移动端隐藏左上角标题，把整行留给组合输入框 */
  .appContainerArea .appTitleArea {
    display: none !important;
  }

  /* 默认占满左右（iframe 内没有 CTA，组合输入框可以直接铺满） */
  .appContainerArea .componentInfoArea {
    right: 16px;
  }

  /* 有右上角「新建 AI Skill」时让位：右侧 16 + 按钮约 103 + 间距 12 */
  .appContainerArea .componentInfoArea.hasHeaderCta {
    right: 132px;
  }

  /* 组合输入框占满剩余宽度（覆盖模板里的内联宽度） */
  .appContainerArea .entryNextAgent {
    flex: 1 1 auto;
    min-width: 0;
  }

  .appContainerArea .entryNextAgentCombo {
    width: 100% !important;
    max-width: none;
  }
}

@media (max-width: 480px) {
  /* 手机宽度不足：收起三个操作按钮，保证组合输入框的可读宽度 */
  .appContainerArea .publishStatusArea {
    display: none !important;
  }
}

/* --------------------------------------------------------------------------
   对话框：实线、直角、24px 标题、44px 控件
   -------------------------------------------------------------------------- */
.app-editor-dialog.el-dialog {
  width: min(520px, calc(100vw - 30px)) !important;
  max-width: calc(100vw - 30px) !important;
  max-height: calc(100vh - 32px);
  padding: 0 !important;
  border: 1px solid #d9d9de !important;
  border-radius: 0 !important;
  background: #ffffff;
  box-shadow: 0 16px 48px rgba(20, 20, 30, 0.18) !important;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-self: center;
  height: auto !important;
}

.app-editor-dialog.knowledge-dialog.el-dialog {
  width: min(640px, calc(100vw - 30px)) !important;
}

.app-editor-dialog .el-dialog__header {
  flex: none;
  margin: 0 !important;
  padding: 24px 56px 16px 24px !important;
  border-bottom: 1px solid #e7e7eb;
}

.app-editor-dialog .el-dialog__title {
  font-size: 1.5rem !important;
  font-weight: 600 !important;
  line-height: 1.3 !important;
  color: #0b0c0c !important;
}

.app-editor-dialog .el-dialog__headerbtn {
  top: 12px !important;
  right: 12px !important;
  width: 40px;
  height: 40px;
  border-radius: 0;
  color: #505a5f;
}

.app-editor-dialog .el-dialog__headerbtn:hover {
  background: #f3f2f1;
  color: #0b0c0c;
}

.app-editor-dialog .el-dialog__headerbtn .el-dialog__close {
  color: #505a5f !important;
  font-size: 20px;
}

.app-editor-dialog .el-dialog__headerbtn:hover .el-dialog__close {
  color: #0b0c0c !important;
}

.app-editor-dialog .el-dialog__headerbtn:focus-visible {
  outline: 3px solid #ffdd00;
  outline-offset: 0;
}

.app-editor-dialog .el-dialog__body {
  flex: 1 1 auto;
  padding: 24px !important;
  overflow-y: auto;
  color: #0b0c0c;
  font-size: 1rem;
}

.app-editor-dialog .el-dialog__footer {
  flex: none;
  padding: 20px 24px !important;
  border-top: 1px solid #e7e7eb;
}

.app-editor-dialog .dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.app-editor-dialog .el-dialog__footer .el-button {
  height: 44px;
  min-width: 96px;
  padding: 0 20px;
  border-radius: 0;
  font-size: 1rem;
  font-weight: 400;
  box-shadow: none;
  transform: none;
}

.app-editor-dialog .el-dialog__footer .el-button:not(.el-button--primary) {
  border: 2px solid #b1b4b6;
  background: #ffffff;
  color: #0b0c0c;
}

.app-editor-dialog
  .el-dialog__footer
  .el-button:not(.el-button--primary):hover {
  background: #f3f2f1;
  border-color: #0b0c0c;
}

.app-editor-dialog .el-dialog__footer .el-button--primary {
  border: 2px solid #1a1a1e;
  background: #1a1a1e;
  color: #ffffff;
}

.app-editor-dialog .el-dialog__footer .el-button--primary:hover {
  border-color: #2b2b31;
  background: #2b2b31;
  color: #ffffff;
}

.app-editor-dialog .el-dialog__footer .el-button:focus-visible,
.app-editor-dialog .el-button:focus-visible {
  outline: 3px solid #ffdd00;
  outline-offset: 0;
}

.app-editor-dialog .el-form-item {
  margin-bottom: 18px;
}

.app-editor-dialog .el-form-item__label {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding-right: 12px;
  color: #505a5f !important;
  font-size: 1rem !important;
  font-weight: 400 !important;
  line-height: 1.5;
}

.app-editor-dialog .el-form-item__content {
  min-height: 44px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: #0b0c0c;
  font-size: 1rem;
  line-height: 1.5;
}

.app-editor-dialog .el-input,
.app-editor-dialog .el-select,
.app-editor-dialog .el-input-number {
  width: 100%;
}

.app-editor-dialog .el-input__wrapper,
.app-editor-dialog .el-select__wrapper {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 0 !important;
  background: #ffffff !important;
  box-shadow: 0 0 0 2px #0b0c0c inset !important;
}

.app-editor-dialog .el-input__inner,
.app-editor-dialog .el-select__placeholder,
.app-editor-dialog .el-select__selected-item {
  font-size: 1rem !important;
  color: #0b0c0c !important;
}

.app-editor-dialog .el-textarea__inner {
  padding: 12px !important;
  border: 2px solid #0b0c0c !important;
  border-radius: 0 !important;
  font-size: 1rem !important;
  line-height: 1.5 !important;
  color: #0b0c0c !important;
  box-shadow: none !important;
}

.app-editor-dialog .el-input__wrapper.is-focus,
.app-editor-dialog .el-select__wrapper.is-focused,
.app-editor-dialog .el-textarea__inner:focus {
  outline: 3px solid #ffdd00 !important;
  outline-offset: 0 !important;
  box-shadow: 0 0 0 2px #0b0c0c inset !important;
}

.app-editor-dialog .price-unit {
  display: inline-block;
  margin-left: 6px;
  color: #505a5f;
  font-size: 1rem;
}

/* 知识库卡片 */
.knowledge-dialog .knowledges-dialog-body {
  max-height: calc(100vh - 320px);
  overflow-y: auto;
  padding-right: 0;
}

.knowledge-dialog .knowledge-item {
  padding: 16px;
  margin-bottom: 16px;
  border: 1px solid #d9d9de;
  background: #fafafa;
}

.knowledge-dialog .knowledge-item:last-of-type {
  margin-bottom: 12px;
}

.knowledge-dialog .knowledge-item-header {
  margin-bottom: 12px;
}

.knowledge-dialog .knowledge-item-title {
  color: #0b0c0c;
  font-size: 1rem;
  font-weight: 600;
}

.knowledge-dialog .knowledge-item .el-form-item {
  margin-bottom: 14px;
}

.knowledge-dialog .knowledge-item .el-form-item:last-child {
  margin-bottom: 0;
}

.knowledge-dialog .add-knowledge-btn {
  width: 100%;
  height: 44px;
  border: 2px solid #1a1a1e;
  border-radius: 0;
  background: #ffffff;
  color: #1a1a1e;
  font-size: 1rem;
}

.knowledge-dialog .add-knowledge-btn:hover {
  background: #f3f2f1;
  border-color: #1a1a1e;
  color: #1a1a1e;
}

.knowledge-dialog .el-button--danger.is-text {
  height: 32px;
  color: #d4351c !important;
  font-size: 1rem;
}

.knowledge-dialog .el-input-group__append {
  height: 44px;
  padding: 0 15px;
  border: 2px solid #0b0c0c !important;
  border-left: 0 !important;
  border-radius: 0 !important;
  background: #f3f2f1 !important;
  box-shadow: none !important;
  color: #0b0c0c !important;
}

.knowledge-dialog .el-input-group__append .el-button {
  height: 40px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: #0b0c0c !important;
  font-size: 1rem;
  box-shadow: none;
}

/* 生成海报 · 积分消耗确认 */
.poster-confirm-dialog .el-dialog__body {
  padding-top: 20px !important;
}

.poster-confirm-lead {
  margin: 0 0 16px;
  color: #0b0c0c;
  font-size: 1rem;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.poster-confirm-cost {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0 0 14px;
  padding: 14px 16px;
  border-left: 4px solid #c33a1e;
  background: #fcfaf3;
}

.poster-confirm-cost-label {
  color: #505a5f;
  font-size: 0.875rem;
}

.poster-confirm-cost-value {
  color: #c33a1e;
  font-size: 2rem;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.01em;
}

.poster-confirm-tip {
  margin: 0;
  color: #505a5f;
  font-size: 0.875rem;
  line-height: 1.65;
}

/* ==========================================================================
   权限设置：顶部第一个下拉菜单入口 + 设置对话框 + 非授权访问 Gate
   ========================================================================== */
.access-menu-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  margin-left: 6px;
  border-radius: 9px;
  background: #c33a1e;
  color: #ffffff;
  font-size: 11px;
  line-height: 1;
}

.permission-dialog-lead {
  margin: 0 0 18px;
  color: #505a5f;
  font-size: 0.95rem;
  line-height: 1.6;
}

.permission-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.permission-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.permission-field label {
  color: #0b0c0c;
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.4;
}

.permission-field input {
  width: 100%;
  height: 44px;
  box-sizing: border-box;
  padding: 0 12px;
  border: 2px solid #0b0c0c;
  border-radius: 0;
  background: #ffffff;
  color: #0b0c0c;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.4;
  outline: none;
}

.permission-field input:focus {
  outline: 3px solid #ffdd00;
  outline-offset: 0;
}

.permission-field p {
  margin: 0;
  color: #505a5f;
  font-size: 0.8125rem;
  line-height: 1.55;
}

.permission-clear {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 8px;
  color: #505a5f;
  font-size: 0.875rem;
  line-height: 1.5;
  cursor: pointer;
}

.permission-clear input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: #1a1a1e;
}

.permission-message {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid;
  font-size: 0.875rem;
  line-height: 1.55;
}

.permission-message.is-error {
  border-color: #d3a19b;
  background: #fdf3f1;
  color: #8f2318;
}

.permission-message.is-success {
  border-color: #a9c9b6;
  background: #f1f8f3;
  color: #1f5c43;
}

.access-gate {
  position: absolute;
  inset: 0;
  z-index: 1800;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 24px;
  overflow: auto;
  background: var(--muse-bg, #fafafc);
}

.access-gate-card {
  width: 100%;
  max-width: 520px;
  box-sizing: border-box;
  padding: 34px 32px 28px;
  border: 1px solid #ded7c7;
  border-top: 3px solid #c33a1e;
  background: #fcfaf3;
  box-shadow: 0 24px 64px -28px rgba(20, 15, 9, 0.48);
}

.access-gate-eyebrow {
  display: block;
  margin-bottom: 10px;
  color: #b23a2b;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.16em;
}

.access-gate-title {
  margin: 0 0 10px;
  color: #1e1a14;
  font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia,
    serif;
  font-size: 26px;
  font-weight: 600;
  line-height: 1.35;
}

.access-gate-desc {
  margin: 0;
  color: #6f6252;
  font-size: 14px;
  line-height: 1.75;
}

.access-gate-countdown {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 22px;
}

.access-gate-clock {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 10px 4px;
  border: 1px solid #e6ddce;
  background: #fffdf8;
}

.access-gate-clock b {
  color: #1e1a14;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
}

.access-gate-clock span {
  color: #9a8d7b;
  font-size: 11px;
  line-height: 1.3;
}

.access-gate-password {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 22px;
}

.access-gate-password > label {
  color: #4a3b2a;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.access-gate-password-row {
  display: flex;
  gap: 8px;
}

.access-gate-password-row input {
  flex: 1 1 auto;
  min-width: 0;
  height: 40px;
  box-sizing: border-box;
  padding: 0 10px;
  border: 1px solid #ded7c7;
  border-radius: 0;
  background: #fffdf8;
  color: #241d14;
  font-family: inherit;
  font-size: 14px;
  outline: none;
}

.access-gate-password-row input:focus {
  border-color: #1f5c43;
  box-shadow: 0 0 0 3px rgba(31, 92, 67, 0.1);
}

.access-gate-password-row button {
  flex: 0 0 auto;
  height: 40px;
  padding: 0 16px;
  border: 1px solid #b23a2b;
  border-radius: 0;
  background: #b23a2b;
  color: #fffdf8;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.access-gate-password-row button:hover {
  background: #9a2f22;
  border-color: #9a2f22;
}

.access-gate-password-error {
  margin: 0;
  color: #8f2318;
  font-size: 12px;
  line-height: 1.5;
}

.access-gate-account {
  margin: 20px 0 0;
  color: #6f6252;
  font-size: 13px;
  line-height: 1.6;
}

.access-gate-foot {
  margin: 22px 0 0;
  padding-top: 12px;
  border-top: 1px solid #ece3d3;
  color: #9a8d7b;
  font-size: 11px;
  line-height: 1.6;
}

@media (max-width: 640px) {
  .access-gate {
    padding: 16px;
  }

  .access-gate-card {
    padding: 26px 20px 22px;
  }

  .access-gate-title {
    font-size: 22px;
  }

  .app-editor-dialog.el-dialog,
  .app-editor-dialog.knowledge-dialog.el-dialog {
    width: calc(100vw - 24px) !important;
    max-width: calc(100vw - 24px) !important;
    margin: 12px auto !important;
    max-height: calc(100vh - 24px);
  }

  .app-editor-dialog .el-dialog__header {
    padding: 20px 52px 14px 20px !important;
  }

  .app-editor-dialog .el-dialog__title {
    font-size: 1.25rem !important;
  }

  .app-editor-dialog .el-dialog__body {
    padding: 20px !important;
  }

  .app-editor-dialog .el-dialog__footer {
    padding: 16px 20px !important;
  }

  .app-editor-dialog .el-dialog__footer .el-button {
    flex: 1 1 0;
    min-width: 0;
    padding: 0 12px;
  }

  .app-editor-dialog .el-form-item {
    display: block;
  }

  .app-editor-dialog .el-form-item__label {
    display: block;
    width: auto !important;
    min-height: 0;
    padding: 0 0 6px !important;
    line-height: 1.4;
  }

  .app-editor-dialog .el-form-item__content {
    margin-left: 0 !important;
  }

  .knowledge-dialog .knowledges-dialog-body {
    max-height: calc(100vh - 300px);
  }
}
</style>
