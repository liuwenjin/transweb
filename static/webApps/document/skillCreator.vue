<template>
  <div
    class="skillCreatorRoot appleRoot"
    :class="{ skillCreatorPage: listsReady }"
  >
    <!-- 与 agent.html 的首屏一致：朱砂短线 + 宋体宣言，然后在下方放创建器 -->
    <header v-if="listsReady" class="skillHero">
      <p class="skillHeroTitle">{{ heroSlogan }}</p>
      <p class="skillHeroSubtitle">{{ heroSlogan1 }}</p>
    </header>

    <div class="appleShell">
      <!-- 状态提示（初始化 / 等待阶段复用；结果页由卡片自身说明） -->
      <div
        v-if="statusMessage && step !== 'result'"
        class="appleNotice"
        :role="statusType === 'error' ? 'alert' : 'status'"
        aria-live="polite"
        :class="{
          'appleNotice--success': statusType === 'success',
          'appleNotice--error': statusType === 'error',
          'appleNotice--info': statusType === 'info',
        }"
      >
        <i
          :class="{
            'el-icon-circle-check': statusType === 'success',
            'el-icon-warning': statusType === 'error',
            'el-icon-info': statusType === 'info',
          }"
          class="appleNotice__icon"
        ></i>
        <span>{{ statusMessage }}</span>
      </div>

      <main class="appleBody">
        <!-- 视图 A：输入需求 -->
        <div v-if="step === 'init'" class="appleStage">
          <div class="appleCard skillInitCard">
            <header v-if="!listsReady" class="skillIntro">
              <span class="skillKicker">{{ t("skillCreator.kicker") }}</span>
              <h2 class="appleTitle appleTitle--sm">{{ t("skillCreator.title") }}</h2>
              <p class="appleSubtitle">{{ t("skillCreator.intro") }}</p>
            </header>

            <div class="appleField skillPromptField">
              <div class="skillFieldHead">
                <label class="appleLabel" for="skillPromptInput">{{
                  t("skillCreator.promptLabel")
                }}</label>
                <span class="skillCounter"
                  >{{ promptLength
                  }}<span class="skillCounterUnit">{{
                    t("skillCreator.charUnit")
                  }}</span></span
                >
              </div>
              <!-- 输入框与操作条共用同一个外框：文本域、清空、算力与生成是一条完整的输入区 -->
              <div class="skillComposer">
                <textarea
                  id="skillPromptInput"
                  ref="promptInput"
                  v-model="prompt"
                  class="skillTextarea"
                  rows="5"
                  spellcheck="false"
                  :placeholder="t('skillCreator.promptPlaceholder')"
                  :aria-label="t('skillCreator.promptAria')"
                  aria-describedby="skillPromptHint"
                  @input="resizePrompt()"
                  @keydown.ctrl.enter.prevent="handleCreate"
                  @keydown.meta.enter.prevent="handleCreate"
                ></textarea>
                <div class="skillComposerBar">
                  <div v-if="hasPrompt" class="skillComposerTools">
                    <button
                      type="button"
                      class="skillClearBtn"
                      @click="clearPrompt()"
                    >
                      <i class="el-icon-delete" aria-hidden="true"></i>
                      <span>{{ t("skillCreator.clear") }}</span>
                    </button>
                    <button
                      type="button"
                      class="skillModelBtn"
                      :title="currentModelLabel"
                      @click="openConfigDialog()"
                    >
                      <i class="el-icon-setting" aria-hidden="true"></i>
                      <span class="skillModelBtnLabel">{{
                        t("skillCreator.modelLabel")
                      }}</span>
                      <strong class="skillModelName">{{ currentModelLabel }}</strong>
                    </button>
                  </div>
                  <el-button
                    class="appleBtn appleBtn--primary skillSubmitBtn"
                    type="primary"
                    :disabled="!canGenerate"
                    :aria-label="ctaLabel"
                    :title="ctaLabel"
                    @click="handleCreate()"
                  >
                    <i class="el-icon-magic-stick" aria-hidden="true"></i>
                    <span class="skillSubmitBtnText skillSubmitBtnText--full">{{
                      ctaLabel
                    }}</span>
                    <span class="skillSubmitBtnText skillSubmitBtnText--compact">{{
                      ctaShortLabel
                    }}</span>
                  </el-button>
                </div>
              </div>
              <p id="skillPromptHint" class="skillFieldHint">
                {{ t("skillCreator.promptHint") }}
              </p>
            </div>

            <div class="skillExamples">
              <div class="skillExamplesHead">
                <span class="appleLabel">{{ t("skillCreator.examplesTitle") }}</span>
                <button
                  type="button"
                  class="skillRefresh"
                  @click="refreshExamples()"
                >
                  <i class="el-icon-refresh" aria-hidden="true"></i>
                  <span>{{ t("skillCreator.refresh") }}</span>
                </button>
              </div>
              <div class="skillExampleGrid">
                <button
                  v-for="item in examples"
                  :key="item.label"
                  type="button"
                  class="skillExample"
                  :aria-label="t('skillCreator.useExample', { label: item.label })"
                  @click="useExample(item)"
                >
                  <span class="skillExampleLabel">{{ item.label }}</span>
                  <span class="skillExampleDesc">{{ item.description }}</span>
                </button>
              </div>
            </div>

            <p class="appleTrustNote">{{ t("skillCreator.trust") }}</p>
          </div>
        </div>

        <!-- 视图 B：等待生成 -->
        <div v-else-if="step === 'waiting'" class="appleStage">
          <div class="appleWait">
            <!-- generateProgressApp 挂载容器：供 webCpu.updateView 注入 -->
            <div ref="waitingStepArea" class="appleWait__app"></div>

            <!-- 进度面板加载渲染前的兜底提示 -->
            <transition name="appleWaitFade">
              <div v-if="!progressAppReady" class="appleWait__loading">
                <div class="appleSpinner"></div>
                <h3 class="appleWait__title">{{ t("skillCreator.waitTitle") }}</h3>
                <p class="appleWait__desc">{{ t("skillCreator.waitDesc") }}</p>
                <div class="appleProgress">
                  <el-progress
                    :percentage="progress"
                    :stroke-width="8"
                    color="#c33a1e"
                    :show-text="false"
                  ></el-progress>
                  <p class="appleProgress__text">{{ progressText }}</p>
                </div>
              </div>
            </transition>
          </div>
        </div>

        <!-- 视图 C：创建结果 -->
        <div v-else class="appleStage">
          <div class="appleCard appleCard--result">
            <div class="appleCard__intro appleCard__intro--center">
              <div class="appleResultHead">
                <div class="appleBadge appleBadge--success">
                  <svg
                    class="appleBadge__check"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M5 12.4 10.2 17.6 19 7.2"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.4"
                      stroke-linecap="square"
                    />
                  </svg>
                </div>
                <button type="button" class="appleBackBtn" @click="handleBack()">
                  <i class="el-icon-refresh-left" aria-hidden="true"></i>
                  <span>{{ t("skillCreator.result.back") }}</span>
                </button>
              </div>
              <h2 class="appleTitle appleTitle--sm">
                {{ skillTitle || t("skillCreator.result.created") }}
              </h2>
              <p class="appleSubtitle">
                {{ skillIntroduce || t("skillCreator.result.ready") }}
              </p>
            </div>

            <!-- URL + 二维码 -->
            <div class="appleResult">
              <div class="appleResult__main">
                <span class="appleLabel">{{ t("skillCreator.result.urlLabel") }}</span>
                <div class="appleUrl">{{ shareUrl }}</div>
                <div class="appleBtnRow">
                  <el-button class="appleBtn appleBtn--secondary" @click="handleCopyUrl()">
                    <i class="el-icon-document-copy" aria-hidden="true"></i>
                    {{ t("skillCreator.result.copy") }}
                  </el-button>
                  <a
                    :href="shareUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="appleBtn appleBtn--link"
                  >
                    <span class="appleBtn__label">{{ t("skillCreator.result.open") }}</span>
                  </a>
                </div>
              </div>

              <div class="appleResult__side">
                <span class="appleLabel">{{ t("skillCreator.result.qrLabel") }}</span>
                <div class="appleQr">
                  <div v-if="qrCodeDataUrl" class="appleQr__img">
                    <img :src="qrCodeDataUrl" :alt="t('skillCreator.result.qrAlt')" />
                  </div>
                  <div v-else class="appleQr__empty">
                    <i class="el-icon-picture-outline" aria-hidden="true"></i>
                  </div>
                </div>
                <span class="appleQr__hint">{{ t("skillCreator.result.qrHint") }}</span>
              </div>
            </div>

            <!-- 本次创建需求：保留一句上下文，方便确认生成目标 -->
            <div v-if="lastPrompt" class="applePromptQuote">
              <span class="appleLabel">{{ t("skillCreator.result.requirement") }}</span>
              <p class="applePromptQuoteText">{{ lastPrompt }}</p>
            </div>

            <div class="appleBtnRow appleBtnRow--footer">
              <el-button
                class="appleBtn appleBtn--secondary appleQrDownloadBtn"
                :disabled="!qrCodeDataUrl"
                @click="handleDownloadQrCode()"
              >
                <i class="el-icon-picture-outline" aria-hidden="true"></i>
                {{ t("skillCreator.result.downloadQr") }}
              </el-button>
              <el-button
                class="appleBtn appleBtn--secondary"
                :loading="downloadingPage"
                @click="handleDownloadPage()"
              >
                <i class="el-icon-download" aria-hidden="true"></i>
                {{ t("skillCreator.result.downloadPage") }}
              </el-button>
            </div>
          </div>
        </div>
      </main>
    </div>

    <!-- 我的 Apps / 社区应用集合：参考 agent.html 的 inputFile.vue -->
    <template v-if="listsReady">
      <section
        v-if="myApps.length"
        class="skillAppsArea skillMyAppsArea"
        aria-labelledby="skillMyAppsTitle"
        :aria-busy="myAppsLoading ? 'true' : 'false'"
      >
        <div class="skillAppsHead">
          <h3 id="skillMyAppsTitle" class="skillSectionKicker">
            {{ t("skillCreator.myApps") }}
          </h3>
        </div>
        <div class="skillMyGrid">
          <button
            v-for="item in myApps"
            :key="item.documentId || item._id"
            type="button"
            class="skillMyCard"
            @click="openAppLink(item)"
          >
            <span class="skillMyCardIcon">
              <el-image
                class="skillMyCardImg"
                :src="item.image"
                :alt="item.title"
                fit="contain"
                lazy
              >
                <template #error>
                  <span class="skillAppCoverFallback">
                    <i class="el-icon-document" aria-hidden="true"></i>
                  </span>
                </template>
              </el-image>
            </span>
            <span class="skillMyCardBody">
              <strong class="skillMyCardTitle" :title="item.title">{{
                item.title
              }}</strong>
              <span class="skillMyCardTime">{{
                t("skillCreator.updatedAt", { time: formatAppTime(item.time) })
              }}</span>
            </span>
          </button>
          <button
            v-if="myApps.length < myAppCount"
            type="button"
            class="skillMyCard skillMyMoreCard"
            aria-haspopup="dialog"
            @click="openMyAppsDialog()"
          >
            <span class="skillMyMoreLabel">{{
              t("skillCreator.myAppsMore")
            }}</span>
          </button>
        </div>
      </section>

      <section
        class="skillAppsArea skillCommunityArea"
        :aria-busy="community.loading || community.loadingMore ? 'true' : 'false'"
      >
        <header class="skillCommunityHead">
          <h3 class="skillCommunityTitle">
            {{ t("skillCreator.communityTitle") }}
          </h3>
          <p class="skillCommunitySub">
            {{ t("skillCreator.communitySubtitle") }}
          </p>
        </header>
        <div class="skillCommunitySearchRow">
          <div class="skillCommunitySearch">
            <el-input
              class="skillCommunityInput"
              v-model="community.searchText"
              :placeholder="t('skillCreator.communitySearchPlaceholder')"
              :aria-label="t('skillCreator.communitySearchPlaceholder')"
              clearable
              @change="searchCommunityApps()"
              @keyup.enter="searchCommunityApps()"
              @clear="searchCommunityApps()"
            >
              <template #prefix>
                <i class="el-icon-search" aria-hidden="true"></i>
              </template>
            </el-input>
            <el-select
              v-if="isPartner"
              v-model="community.selectedOwner"
              class="skillCommunityOwner"
              :aria-label="t('skillCreator.communityOwnerLabel')"
              @change="searchCommunityApps()"
            >
              <el-option
                :label="t('skillCreator.communityOwnerAll')"
                value="all"
              ></el-option>
              <el-option
                :label="t('skillCreator.communityOwnerMe')"
                value="me"
              ></el-option>
            </el-select>
          </div>
        </div>

        <div
          v-if="community.loading && !community.appCards.length"
          class="skillCommunityState"
          role="status"
        >
          {{ t("skillCreator.communityLoading") }}
        </div>
        <div
          v-else-if="community.failed && !community.appCards.length"
          class="skillCommunityState skillCommunityState--error"
          role="alert"
        >
          <span>{{ t("skillCreator.communityLoadFail") }}</span>
          <button
            type="button"
            class="skillCommunityRetry"
            @click="retryCommunityApps()"
          >
            {{ t("skillCreator.communityRetry") }}
          </button>
        </div>
        <div
          v-else-if="!community.appCards.length"
          class="skillCommunityEmpty"
          role="status"
        >
          <span>{{ t("skillCreator.communityEmpty") }}</span>
        </div>
        <div v-else class="skillCommunityGrid">
          <button
            v-for="card in community.appCards"
            :key="card.documentId || card._id"
            type="button"
            class="skillAppCard"
            @click="openAppLink(card)"
          >
            <span class="skillAppCover">
              <el-image
                class="skillAppCoverImg"
                :src="card.image"
                :alt="card.title"
                fit="contain"
                lazy
              >
                <template #error>
                  <span class="skillAppCoverFallback">
                    <i class="el-icon-picture-outline" aria-hidden="true"></i>
                  </span>
                </template>
              </el-image>
              <span v-if="card.tag" class="skillAppTag">{{ card.tag }}</span>
            </span>
            <span class="skillAppBody">
              <el-avatar
                class="skillAppAvatar"
                :src="card.avatar"
                :size="36"
              >{{ (card.author || "?").slice(0, 1) }}</el-avatar>
              <span class="skillAppMeta">
                <strong class="skillAppTitle" :title="card.title">{{
                  card.title
                }}</strong>
                <span class="skillAppSub">
                  <span class="skillAppAuthor">{{ card.author }}</span>
                  <span class="skillAppDot" aria-hidden="true">·</span>
                  <span>{{
                    t("skillCreator.usageCount", { count: card.usageCount })
                  }}</span>
                </span>
              </span>
            </span>
          </button>
        </div>
        <div v-if="community.appCards.length" class="skillCommunityFoot">
          <button
            v-if="community.failed"
            type="button"
            class="skillCommunityMore"
            @click="retryCommunityApps()"
          >
            {{ t("skillCreator.communityRetry") }}
          </button>
          <button
            v-else-if="community.hasMore"
            type="button"
            class="skillCommunityMore"
            :disabled="community.loadingMore"
            @click="loadMoreCommunityApps()"
          >
            {{
              community.loadingMore
                ? t("skillCreator.communityLoadingMore")
                : t("skillCreator.communityLoadMore")
            }}
          </button>
          <span v-else class="skillCommunityEnd">{{
            t("skillCreator.communityAllLoaded")
          }}</span>
        </div>
      </section>
    </template>

    <!-- 我的 Apps「更多」：与 agentGenerator 页一致，点开后用对话框展示全部 -->
    <el-dialog
      v-model="myAppsDialog.visible"
      class="skill-my-apps-dialog"
      modal-class="skill-my-apps-overlay"
      :title="t('skillCreator.myAppsDialogTitle')"
      width="900"
      align-center
      :append-to-body="false"
    >
      <div class="skillMyDialogBody">
        <div class="skillMyDialogSearchRow">
          <div class="skillCommunitySearch skillMyDialogSearch">
            <el-input
              class="skillCommunityInput"
              v-model="myAppsDialog.searchText"
              :placeholder="t('skillCreator.myAppsSearchPlaceholder')"
              :aria-label="t('skillCreator.myAppsSearchPlaceholder')"
              clearable
              @keyup.enter="searchMyAppsDialog()"
              @clear="clearMyAppsSearch()"
            >
              <template #prefix>
                <i class="el-icon-search" aria-hidden="true"></i>
              </template>
            </el-input>
            <button
              type="button"
              class="skillMyDialogSearchBtn"
              @click="searchMyAppsDialog()"
            >
              {{ t("skillCreator.myAppsSearchAction") }}
            </button>
          </div>
        </div>
        <div
          ref="myAppsDialogScroll"
          class="skillMyDialogScroll"
          :aria-busy="myAppsDialog.loading ? 'true' : 'false'"
          @scroll="onMyAppsDialogScroll"
        >
          <div
            v-if="myAppsDialog.loading && !myAppsDialog.items.length"
            class="skillMyDialogState"
            role="status"
          >
            {{ t("skillCreator.communityLoading") }}
          </div>
          <div
            v-else-if="myAppsDialog.failed && !myAppsDialog.items.length"
            class="skillMyDialogState skillMyDialogState--error"
            role="alert"
          >
            <span>{{ t("skillCreator.communityLoadFail") }}</span>
            <button
              type="button"
              class="skillMyDialogRetry"
              @click="retryMyAppsDialog()"
            >
              {{ t("skillCreator.communityRetry") }}
            </button>
          </div>
          <div
            v-else-if="!myAppsDialog.items.length"
            class="skillMyDialogState"
            role="status"
          >
            {{
              myAppsDialog.keyword
                ? t("skillCreator.myAppsSearchEmpty")
                : t("skillCreator.communityEmpty")
            }}
          </div>
          <template v-else>
            <div class="skillMyDialogGrid">
              <div
                v-for="item in myAppsDialog.items"
                :key="item.documentId || item._id"
                class="skillMyCard skillMyDialogCard"
              >
                <button
                  type="button"
                  class="skillMyDialogCardOpen"
                  @click="openAppLink(item)"
                >
                  <span class="skillMyCardIcon">
                    <el-image
                      class="skillMyCardImg"
                      :src="item.image"
                      :alt="item.title"
                      fit="contain"
                      lazy
                    >
                      <template #error>
                        <span class="skillAppCoverFallback">
                          <i class="el-icon-document" aria-hidden="true"></i>
                        </span>
                      </template>
                    </el-image>
                  </span>
                  <span class="skillMyCardBody">
                    <strong class="skillMyCardTitle" :title="item.title">{{
                      item.title
                    }}</strong>
                    <span class="skillMyCardMeta">
                      <span
                        class="skillMyCardStatus"
                        :class="{ 'is-published': item.published }"
                      >
                        {{
                          item.published
                            ? t("skillCreator.myAppsPublished")
                            : t("skillCreator.myAppsUnpublished")
                        }}
                      </span>
                      <span class="skillMyCardTime">{{
                        t("skillCreator.updatedAt", {
                          time: formatAppTime(item.time),
                        })
                      }}</span>
                    </span>
                  </span>
                </button>
                <el-popover
                  v-model:visible="item.deleteConfirming"
                  placement="top-end"
                  :width="250"
                  trigger="click"
                  popper-class="skill-my-delete-popover"
                  @show="closeOtherDeletePopovers(item)"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="skillMyDialogDelete"
                      :disabled="!!myAppsDialog.deletingId"
                      :aria-label="
                        t('skillCreator.myAppsDeleteAria', {
                          title: item.title,
                        })
                      "
                      @click="closeOtherDeletePopovers(item)"
                    >
                      {{
                        myAppsDialog.deletingId ===
                        (item.documentId || item._id)
                          ? t("skillCreator.myAppsDeleting")
                          : t("skillCreator.myAppsDelete")
                      }}
                    </button>
                  </template>
                  <div
                    class="skillMyDeleteConfirm"
                    role="alertdialog"
                    style="display: flex; flex-direction: column; gap: 12px"
                  >
                    <div
                      class="skillMyDeleteConfirmText"
                      style="color: #191817; font-size: 13px; line-height: 1.6"
                    >
                      {{
                        t("skillCreator.myAppsDeleteConfirm", {
                          title: item.title,
                        })
                      }}
                    </div>
                    <div
                      class="skillMyDeleteConfirmActions"
                      style="display: flex; justify-content: flex-end; gap: 8px"
                    >
                      <button
                        type="button"
                        class="skillMyDeleteCancel"
                        style="height: 30px; padding: 0 12px; border: 1px solid #c9c2b1; background: #fcfaf3; color: #191817; font: inherit; font-size: 12px; cursor: pointer"
                        @click="item.deleteConfirming = false"
                      >
                        {{ t("skillCreator.configCancel") }}
                      </button>
                      <button
                        type="button"
                        class="skillMyDeleteConfirmOk"
                        style="height: 30px; padding: 0 12px; border: 1px solid #a83a1e; background: #a83a1e; color: #fcfaf3; font: inherit; font-size: 12px; cursor: pointer"
                        :disabled="!!myAppsDialog.deletingId"
                        @click="deleteMyApp(item)"
                      >
                        {{ t("skillCreator.myAppsDeleteConfirmAction") }}
                      </button>
                    </div>
                  </div>
                </el-popover>
              </div>
            </div>
            <div
              v-if="myAppsDialog.failed"
              class="skillMyDialogFoot"
              role="alert"
            >
              <span>{{ t("skillCreator.communityLoadFail") }}</span>
              <button
                type="button"
                class="skillMyDialogRetry"
                @click="retryMyAppsDialog()"
              >
                {{ t("skillCreator.communityRetry") }}
              </button>
            </div>
            <div
              v-else-if="myAppsDialog.loading"
              class="skillMyDialogFoot"
              role="status"
            >
              {{ t("skillCreator.communityLoading") }}
            </div>
            <div
              v-else-if="myAppsDialog.hasMore"
              class="skillMyDialogFoot"
            >
              <button
                type="button"
                class="skillCommunityMore"
                @click="loadMoreMyAppsDialog()"
              >
                {{ t("skillCreator.communityLoadMore") }}
              </button>
            </div>
            <div v-else class="skillMyDialogFoot">
              <span class="skillCommunityEnd">{{
                t("skillCreator.communityAllLoaded")
              }}</span>
            </div>
          </template>
        </div>
      </div>
    </el-dialog>

    <!-- 算力配置：沿用 input.vue 的模型配置（apiName / model / 自定义 URL 与 Key） -->
    <el-dialog
      v-model="configDialog.visible"
      class="custom-dragging-style input-config-dialog skill-config-dialog"
      :title="t('skillCreator.configTitle')"
      width="600"
      align-center
      append-to-body
    >
      <el-form
        :label-width="configDialog.labelWidth"
        label-position="left"
        :model="configDialog.value"
      >
        <el-form-item>
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configProvider") }}</span>
          </template>
          <el-select
            size="small"
            :placeholder="t('skillCreator.configProviderPlaceholder')"
            v-model="configDialog.value.apiName"
            @change="handleChangeConfig('apiName')"
          >
            <el-option
              v-for="d in apiNameOptions"
              :key="d.value"
              :value="d.value"
              :label="d.label"
            ></el-option>
          </el-select>
        </el-form-item>
        <el-form-item v-if="configDialog.value.apiName === 'custom'">
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configUrl") }}</span>
          </template>
          <el-input
            size="small"
            :placeholder="t('skillCreator.configUrlPlaceholder')"
            v-model="configDialog.value.url"
            clearable
          ></el-input>
        </el-form-item>
        <el-form-item>
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configModel") }}</span>
          </template>
          <el-select
            v-if="configDialog.value.apiName !== 'custom'"
            size="small"
            :placeholder="t('skillCreator.configModelPlaceholder')"
            v-model="configDialog.value.model"
            @change="handleChangeConfig('model')"
            clearable
          >
            <el-option
              v-for="d in configDialog.formData.modelMap[configDialog.value.apiName] || []"
              :key="d.value"
              :value="d.value"
              :label="d.label"
            ></el-option>
          </el-select>
          <el-input
            v-else
            size="small"
            :placeholder="t('skillCreator.configCustomModel')"
            v-model="configDialog.value.model"
            clearable
          ></el-input>
        </el-form-item>
        <el-form-item v-if="configDialog.value.apiName === 'custom'">
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configApiKey") }}</span>
          </template>
          <el-input
            size="small"
            type="password"
            :placeholder="t('skillCreator.configApiKeyPlaceholder')"
            v-model="configDialog.value.apiKey"
            clearable
          ></el-input>
        </el-form-item>
        <el-form-item v-if="configDialog.value.apiName !== 'custom'">
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configPriceIn") }}</span>
          </template>
          <span class="skillConfigValue">{{ currentPrice.in }}</span>
          <span class="skillConfigValue skillConfigUnit">{{
            t("skillCreator.configPriceUnit")
          }}</span>
        </el-form-item>
        <el-form-item v-if="configDialog.value.apiName !== 'custom'">
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configPriceOut") }}</span>
          </template>
          <span class="skillConfigValue">{{ currentPrice.out }}</span>
          <span class="skillConfigValue skillConfigUnit">{{
            t("skillCreator.configPriceUnit")
          }}</span>
        </el-form-item>
        <el-form-item v-if="configDialog.value.apiName !== 'custom'">
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configCommission") }}</span>
          </template>
          <span class="skillConfigValue">0.1</span>
        </el-form-item>
        <el-form-item v-else>
          <template #label>
            <span class="skillConfigLabel">{{ t("skillCreator.configForwardPrice") }}</span>
          </template>
          <span class="skillConfigValue">{{ t("skillCreator.configForwardPriceValue") }}</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="configDialog.visible = false">{{
            t("skillCreator.configCancel")
          }}</el-button>
          <el-button type="primary" @click="confirmSelected()">{{
            t("skillCreator.configConfirm")
          }}</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script>
export default {
  name: "SkillCreator",
  data: function () {
      var COPY = {
        zh: {
          "skillCreator.kicker": "AI SKILL / CREATOR",
          "skillCreator.title": "一句话，做一个 Skill 应用",
          "skillCreator.intro":
            "描述你想解决的问题，AI 会完成需求分析、质量约束、页面模板与提示词，生成一个可以直接使用的 Skill 应用。",
          "skillCreator.promptLabel": "需求描述",
          "skillCreator.charUnit": "字",
          "skillCreator.promptPlaceholder":
            "描述你想让这个 Skill 做什么。例如：把会议记录整理成带负责人和行动项的会议纪要。",
          "skillCreator.promptAria": "Skill 需求描述",
          "skillCreator.promptHint":
            "写清输入、处理与输出，生成效果更稳定。Ctrl / ⌘ + Enter 可直接生成。",
          "skillCreator.examplesTitle": "没有灵感？试试这些",
          "skillCreator.refresh": "换一批",
          "skillCreator.clear": "清空",
          "skillCreator.useExample": "填入示例：{label}",
          "skillCreator.modelLabel": "算力",
          "skillCreator.modelDefault": "默认模型",
          "skillCreator.cta": "立即生成 Skill 应用",
          "skillCreator.ctaShort": "立即生成",
          "skillCreator.ctaEmpty": "请先描述你的需求",
          "skillCreator.generating": "正在生成…",
          "skillCreator.trust":
            "按实际用量计费 · 生成后展示访问地址 · 可继续编辑和迭代",
          "skillCreator.waitTitle": "Skill 正在生成中",
          "skillCreator.waitDesc":
            "正在分析需求、生成页面模板与提示词，完成后会自动展示结果…",
          "skillCreator.waitingText": "正在生成，请稍候…",
          "skillCreator.stepAnalyze": "解析需求意图",
          "skillCreator.stepQuality": "提炼质量约束",
          "skillCreator.stepTemplate": "生成页面模板",
          "skillCreator.stepPolish": "润色模板与提示词",
          "skillCreator.stepAssemble": "合成 Skill 应用",
          "skillCreator.emptyPrompt": "请先描述你想创建的 Skill",
          "skillCreator.failed": "生成失败，请稍后重试",
          "skillCreator.copyOk": "Skill 地址已复制",
          "skillCreator.copyFail": "复制失败，请手动选择复制",
          "skillCreator.downloadFail": "下载失败，请重试",
          "skillCreator.result.created": "Skill 创建成功",
          "skillCreator.result.ready":
            "你的 Skill 已就绪，可通过以下方式访问与分发",
          "skillCreator.result.urlLabel": "Skill 访问地址",
          "skillCreator.result.copy": "复制链接",
          "skillCreator.result.open": "打开 Skill",
          "skillCreator.result.qrLabel": "扫码使用",
          "skillCreator.result.qrAlt": "Skill 访问地址二维码",
          "skillCreator.result.qrHint": "手机扫码即可使用",
          "skillCreator.result.requirement": "本次创建需求",
          "skillCreator.result.downloadQr": "下载二维码",
          "skillCreator.result.downloadPage": "下载 Skill 网页",
          "skillCreator.result.back": "返回重新创建",
          "skillCreator.configTitle": "配置 AI 算力",
          "skillCreator.configProvider": "算力供应商",
          "skillCreator.configProviderPlaceholder": "选择一个平台",
          "skillCreator.configProviderForeign": "国外(默认)",
          "skillCreator.configProviderDomestic": "国内(默认)",
          "skillCreator.configProviderCustom": "自定义",
          "skillCreator.configUrl": "API URL",
          "skillCreator.configUrlPlaceholder": "请输入 API 的 URL",
          "skillCreator.configModel": "模型名称",
          "skillCreator.configModelPlaceholder": "选择一个模型",
          "skillCreator.configCustomModel": "输入模型参数名称",
          "skillCreator.configApiKey": "API Key",
          "skillCreator.configApiKeyPlaceholder": "请输入 API Key",
          "skillCreator.configPriceIn": "价格(输入)",
          "skillCreator.configPriceOut": "价格(输出)",
          "skillCreator.configPriceUnit": "(积分 / 百万 tokens)",
          "skillCreator.configCommission": "佣金比例",
          "skillCreator.configForwardPrice": "价格(转发)",
          "skillCreator.configForwardPriceValue": "100 积分 / 次",
          "skillCreator.configCancel": "取消",
          "skillCreator.configConfirm": "确认",
          "skillCreator.configNeedModel": "请先选择一个模型",
          "skillCreator.myApps": "我的 Apps",
          "skillCreator.myAppsMore": "更多",
          "skillCreator.myAppsDialogTitle": "更多我的 Apps",
          "skillCreator.myAppsSearchPlaceholder": "搜索我的 Apps",
          "skillCreator.myAppsSearchAction": "搜索",
          "skillCreator.myAppsSearchEmpty": "没有找到匹配的 Apps",
          "skillCreator.myAppsPublished": "已发布",
          "skillCreator.myAppsUnpublished": "未发布",
          "skillCreator.myAppsDelete": "删除",
          "skillCreator.myAppsDeleteAria": "删除「{title}」",
          "skillCreator.myAppsDeleteConfirm":
            "确定删除「{title}」吗？删除后无法恢复。",
          "skillCreator.myAppsDeleteConfirmAction": "确认删除",
          "skillCreator.myAppsDeleting": "删除中…",
          "skillCreator.myAppsDeleteSuccess": "已删除",
          "skillCreator.myAppsDeleteFail": "删除失败，请稍后重试",
          "skillCreator.communityKicker": "COMMUNITY",
          "skillCreator.communityTitle": "自由的创新，无需限制",
          "skillCreator.communitySubtitle": "探索最新社区应用集合",
          "skillCreator.communitySearchPlaceholder": "搜索 Apps",
          "skillCreator.communityOwnerLabel": "创作者",
          "skillCreator.communityOwnerAll": "所有",
          "skillCreator.communityOwnerMe": "我的",
          "skillCreator.communityLoading": "加载中…",
          "skillCreator.communityLoadingMore": "正在加载更多…",
          "skillCreator.communityLoadMore": "加载更多",
          "skillCreator.communityAllLoaded": "已加载全部",
          "skillCreator.communityEmpty": "暂无数据",
          "skillCreator.communityLoadFail": "加载失败，请稍后重试",
          "skillCreator.communityRetry": "重试",
          "skillCreator.updatedAt": "更新于 {time}",
          "skillCreator.usageCount": "{count} 次使用",
          "skillCreator.anonymous": "匿名",
          "skillCreator.heroTitle": "你的需求，AI 即刻替你实现",
          "skillCreator.heroSubtitle": "一句话描述，一键生成专属 AI Skill 应用",
        },
        en: {
          "skillCreator.kicker": "AI SKILL / CREATOR",
          "skillCreator.title": "Describe it. Ship a Skill.",
          "skillCreator.intro":
            "Tell us what you need. AI runs requirement analysis, quality constraints, page templates and prompt polishing to build a ready-to-use Skill app.",
          "skillCreator.promptLabel": "What should it do?",
          "skillCreator.charUnit": "chars",
          "skillCreator.promptPlaceholder":
            "Describe what this Skill should do — e.g. turn a meeting transcript into action items with owners.",
          "skillCreator.promptAria": "Skill requirement description",
          "skillCreator.promptHint":
            "Name the input, the job and the output for best results. Ctrl / ⌘ + Enter starts instantly.",
          "skillCreator.examplesTitle": "Need inspiration? Try one",
          "skillCreator.refresh": "Shuffle",
          "skillCreator.clear": "Clear",
          "skillCreator.useExample": "Use example: {label}",
          "skillCreator.modelLabel": "Model",
          "skillCreator.modelDefault": "Default model",
          "skillCreator.cta": "Generate Skill app",
          "skillCreator.ctaShort": "Generate",
          "skillCreator.ctaEmpty": "Describe your idea first",
          "skillCreator.generating": "Generating…",
          "skillCreator.trust":
            "Pay per use · Shareable link when ready · Editable afterwards",
          "skillCreator.waitTitle": "Building your Skill…",
          "skillCreator.waitDesc":
            "Analysing the requirement, drafting the page template and prompt — results appear automatically.",
          "skillCreator.waitingText": "Generating, one moment…",
          "skillCreator.stepAnalyze": "Understanding the request",
          "skillCreator.stepQuality": "Setting quality constraints",
          "skillCreator.stepTemplate": "Generating the page template",
          "skillCreator.stepPolish": "Polishing template and prompt",
          "skillCreator.stepAssemble": "Assembling the Skill app",
          "skillCreator.emptyPrompt": "Describe the Skill you want first",
          "skillCreator.failed": "Generation failed — please try again",
          "skillCreator.copyOk": "Skill URL copied",
          "skillCreator.copyFail": "Copy failed — please copy manually",
          "skillCreator.downloadFail": "Download failed — please try again",
          "skillCreator.result.created": "Skill created",
          "skillCreator.result.ready":
            "Your Skill is ready. Access and share it below.",
          "skillCreator.result.urlLabel": "Skill URL",
          "skillCreator.result.copy": "Copy link",
          "skillCreator.result.open": "Open Skill",
          "skillCreator.result.qrLabel": "Scan to use",
          "skillCreator.result.qrAlt": "QR code for the Skill URL",
          "skillCreator.result.qrHint": "Scan with your phone to use it",
          "skillCreator.result.requirement": "Requirement for this build",
          "skillCreator.result.downloadQr": "Download QR code",
          "skillCreator.result.downloadPage": "Download Skill page",
          "skillCreator.result.back": "Create another",
          "skillCreator.configTitle": "Configure AI compute",
          "skillCreator.configProvider": "Provider",
          "skillCreator.configProviderPlaceholder": "Choose a provider",
          "skillCreator.configProviderForeign": "Overseas (default)",
          "skillCreator.configProviderDomestic": "China (default)",
          "skillCreator.configProviderCustom": "Custom",
          "skillCreator.configUrl": "API URL",
          "skillCreator.configUrlPlaceholder": "Enter the API URL",
          "skillCreator.configModel": "Model",
          "skillCreator.configModelPlaceholder": "Choose a model",
          "skillCreator.configCustomModel": "Enter the model name",
          "skillCreator.configApiKey": "API Key",
          "skillCreator.configApiKeyPlaceholder": "Enter the API Key",
          "skillCreator.configPriceIn": "Input price",
          "skillCreator.configPriceOut": "Output price",
          "skillCreator.configPriceUnit": "(points / million tokens)",
          "skillCreator.configCommission": "Commission",
          "skillCreator.configForwardPrice": "Forward price",
          "skillCreator.configForwardPriceValue": "100 points / call",
          "skillCreator.configCancel": "Cancel",
          "skillCreator.configConfirm": "Confirm",
          "skillCreator.configNeedModel": "Please choose a model first",
          "skillCreator.myApps": "My Apps",
          "skillCreator.myAppsMore": "More",
          "skillCreator.myAppsDialogTitle": "More of My Apps",
          "skillCreator.myAppsSearchPlaceholder": "Search my apps",
          "skillCreator.myAppsSearchAction": "Search",
          "skillCreator.myAppsSearchEmpty": "No matching apps found",
          "skillCreator.myAppsPublished": "Published",
          "skillCreator.myAppsUnpublished": "Unpublished",
          "skillCreator.myAppsDelete": "Delete",
          "skillCreator.myAppsDeleteAria": "Delete “{title}”",
          "skillCreator.myAppsDeleteConfirm":
            "Delete “{title}”? This cannot be undone.",
          "skillCreator.myAppsDeleteConfirmAction": "Delete",
          "skillCreator.myAppsDeleting": "Deleting…",
          "skillCreator.myAppsDeleteSuccess": "Deleted",
          "skillCreator.myAppsDeleteFail": "Delete failed. Please try again.",
          "skillCreator.communityKicker": "COMMUNITY",
          "skillCreator.communityTitle": "Free to create, no limits",
          "skillCreator.communitySubtitle": "Explore the latest community apps",
          "skillCreator.communitySearchPlaceholder": "Search apps",
          "skillCreator.communityOwnerLabel": "Creator",
          "skillCreator.communityOwnerAll": "All",
          "skillCreator.communityOwnerMe": "Mine",
          "skillCreator.communityLoading": "Loading…",
          "skillCreator.communityLoadingMore": "Loading more…",
          "skillCreator.communityLoadMore": "Load more",
          "skillCreator.communityAllLoaded": "All loaded",
          "skillCreator.communityEmpty": "No apps yet",
          "skillCreator.communityLoadFail":
            "Failed to load — please try again",
          "skillCreator.communityRetry": "Retry",
          "skillCreator.updatedAt": "Updated {time}",
          "skillCreator.usageCount": "{count} uses",
          "skillCreator.anonymous": "Anonymous",
          "skillCreator.heroTitle": "Your need, built the moment you ask",
          "skillCreator.heroSubtitle":
            "Describe it in one sentence and create your own AI Skill app",
        },
      };

      var EXAMPLE_POOL_ZH = [
        {
          label: "故事创作，脑洞无限",
          description:
            "输入故事开头或主题，AI 自动生成完整故事，包含人物、情节和高潮。",
        },
        {
          label: "课程讲义，智能浓缩",
          description: "将教材或讲义内容浓缩成逻辑清晰、重点突出的教学文档。",
        },
        {
          label: "方案策划，自动排版",
          description:
            "根据初步方案输入，生成结构清楚、语言流畅的可直接使用文档。",
        },
        {
          label: "引用整合，学术规范",
          description:
            "自动生成论文所需参考文献和引用格式，减少手工整理负担。",
        },
        {
          label: "文档一键，幻灯大纲",
          description:
            "面对枯燥的长篇 PDF 教材无从下手？AI 直接将其拆解为逻辑分明、自带金句和互动提问的 PPT 演讲大纲。",
        },
        {
          label: "随堂测试，自动出题",
          description:
            "根据授课内容秒级生成配套的单选、多选及讨论题，并附带详细的解题思路与评分标准。",
        },
        {
          label: "会议纪要，行动闭环",
          description:
            "从杂乱的速记中过滤废话，自动生成包含“议定事项”、“责任人”及“截止日期”的正式纪要，让会议真正落地。",
        },
        {
          label: "合同条款，风险筛查",
          description:
            "商务小白必备。扫描合同文本，用大白话指出其中的“责任不对等”、“陷阱条款”或“赔偿漏洞”，防范法律风险。",
        },
        {
          label: "摘要升华，学术质感",
          description:
            "将口语化的实验过程描述，重构为符合顶刊要求的、充满专业高级感和逻辑严谨性的学术摘要。",
        },
        {
          label: "润色降重，语义替换",
          description:
            "在不改变原意的前提下，通过深度句式重组和近义词替换，有效降低论文查重率，同时提升表达流畅度。",
        },
        {
          label: "小红书感，情绪种草",
          description:
            "自动为产品说明植入大量 Emoji、亲切口吻和热门标签，制造出让人忍不住想点赞收藏的爆款“氛围感”文案。",
        },
        {
          label: "短视频，黄金开头",
          description:
            "针对视频完播率低的痛点，设计 5 个能在前 3 秒精准钩住用户注意力、大幅提升停留时长的黄金开头（Hook）。",
        },
      ];

      var EXAMPLE_POOL_EN = [
        {
          label: "Story spark",
          description:
            "Turn a story opening or theme into a complete story with characters, plot and a climax.",
        },
        {
          label: "Lecture notes, distilled",
          description:
            "Condense a textbook or handout into a clear, focused teaching document.",
        },
        {
          label: "Proposal drafting",
          description:
            "Turn rough ideas into a well-structured, readable proposal ready to use.",
        },
        {
          label: "Citation formatting",
          description:
            "Generate references and citation formats for a paper and cut the manual cleanup.",
        },
        {
          label: "Slides from a document",
          description:
            "Break a long PDF or handout into a slide outline with key lines and interactive questions.",
        },
        {
          label: "Quick quiz generator",
          description:
            "Create single-choice, multiple-choice and discussion questions from lesson content, with answers and mark schemes.",
        },
        {
          label: "Meeting notes",
          description:
            "Filter rough notes into decisions, owners and due dates in a clean, formal summary.",
        },
        {
          label: "Contract risk scan",
          description:
            "Highlight one-sided clauses, traps and liability gaps in plain language.",
        },
        {
          label: "Abstract polish",
          description:
            "Rewrite a casual experiment description as a rigorous, publication-ready abstract.",
        },
        {
          label: "Rephrase & tighten",
          description:
            "Restructure sentences and swap synonyms to lower similarity while keeping the meaning.",
        },
        {
          label: "Social posts that convert",
          description:
            "Add the right tone, emoji and hashtags to product copy for a scroll-stopping social post.",
        },
        {
          label: "Hook writer for short video",
          description:
            "Write five hooks that grab attention in the first three seconds and lift watch time.",
        },
      ];

    return {
      COPY: COPY,
      EXAMPLE_POOL_ZH: EXAMPLE_POOL_ZH,
      EXAMPLE_POOL_EN: EXAMPLE_POOL_EN,
      // 流程状态机：init -> waiting -> result
      step: "init",
      // 当前语言：由 main.js 的 window.__APP_LANG__ 与 applangchange 事件驱动
      lang: "zh",
      // 需求描述
      prompt: "",
      // 初始化后记录 textarea 的基准高度，自动增高只增不减
      promptBaseHeight: 0,
      // 本次已提交的需求（结果页展示）
      lastPrompt: "",
      examples: [],
      isTransforming: false,
      statusMessage: "",
      statusType: "info",
      // 等待状态模拟进度
      progress: 0,
      progressText: "",
      // generateProgressApp 是否已完成加载渲染
      progressAppReady: false,
      skillId: "",
      skillTitle: "",
      skillIntroduce: "",
      skillUrl: "",
      qrCodeDataUrl: "",
      downloadingPage: false,
      defaultModel: "",
      defaultPlatform: "",
      configDialog: {
        visible: false,
        value: {
          inputType: "",
          apiName: "",
          model: "",
        },
        labelWidth: 130,
        formData: {
          priceMap: {},
          modelMap: {
            国外: [],
            国内: [],
          },
        },
      },
      // —— 我的 Apps / 社区应用合集（参考 agent.html 的 inputFile.vue） ——
      // 仅在 skill.html 的创建器上下文（main.js 写入了 window.appName）启用，
      // 避免在 workspace 等只内嵌创建器的场景里多出一套列表。
      listsReady: !!(typeof window !== "undefined" && window.appName),
      isPartner: false,
      myApps: [],
      myAppCount: 0,
      myAppsPageSize: 5,
      myAppsLoading: false,
      myAppsDialog: {
        visible: false,
        searchText: "",
        keyword: "",
        loading: false,
        failed: false,
        items: [],
        total: 0,
        page: 0,
        pageSize: 10,
        hasMore: false,
        deletingId: "",
        requestId: 0,
      },
      loginHandler: null,
      community: {
        searchText: "",
        selectedOwner: "all",
        appCards: [],
        loading: false,
        loadingMore: false,
        page: 1,
        pageSize: 8,
        total: 0,
        hasMore: true,
        failed: false,
        requestId: 0,
      },
    };
  },
  computed: {
    skillAppMeta: function () {
      try {
        var map = window.agentMap || {};
        var app = (window.appName && map[window.appName]) || {};
        return app.meta || {};
      } catch (e) {
        return {};
      }
    },
    heroSlogan: function () {
      var meta = this.skillAppMeta;
      var logged = false;
      try {
        logged = !!localStorage.folderName;
      } catch (e) {}
      var text = (logged && meta.extraSlogan) || meta.slogan || "";
      return text || this.t("skillCreator.heroTitle");
    },
    heroSlogan1: function () {
      var meta = this.skillAppMeta;
      var logged = false;
      try {
        logged = !!localStorage.folderName;
      } catch (e) {}
      var text = (logged && meta.extraSlogan1) || meta.slogan1 || "";
      return text || this.t("skillCreator.heroSubtitle");
    },
    promptLength: function () {
      return String(this.prompt || "").length;
    },
    hasPrompt: function () {
      return String(this.prompt || "").length > 0;
    },
    canGenerate: function () {
      return String(this.prompt || "").trim().length > 0 && !this.isTransforming;
    },
    ctaLabel: function () {
      if (this.isTransforming) return this.t("skillCreator.generating");
      return this.t("skillCreator.cta");
    },
    ctaShortLabel: function () {
      if (this.isTransforming) return this.t("skillCreator.generating");
      return this.t("skillCreator.ctaShort");
    },
    // 分享地址单一数据源：展示、复制链接、打开预览、二维码、下载网页均读取该值
    shareUrl: function () {
      return String(this.skillUrl || "").trim();
    },
    currentModelLabel: function () {
      var value = this.configDialog.value || {};
      return (
        value.model || this.defaultModel || this.t("skillCreator.modelDefault")
      );
    },
    currentPrice: function () {
      var formData = this.configDialog.formData || {};
      var map = formData.priceMap || {};
      var value = this.configDialog.value || {};
      return map[value.model || this.defaultModel] || {};
    },
    apiNameOptions: function () {
      return [
        {
          label: this.t("skillCreator.configProviderForeign"),
          value: "国外",
        },
        {
          label: this.t("skillCreator.configProviderDomestic"),
          value: "国内",
        },
        {
          label: this.t("skillCreator.configProviderCustom"),
          value: "custom",
        },
      ];
    },
  },
  watch: {
    // 地址变化时重新生成二维码，确保二维码始终与展示地址一致
    skillUrl: function (val) {
      if (val) {
        this.generateQrCode(this.shareUrl);
      } else {
        this.qrCodeDataUrl = "";
      }
    },
  },
  beforeUnmount: function () {
    window.removeEventListener("applangchange", this.onLangChange);
    window.removeEventListener("resize", this.onWindowResize);
    try {
      if (
        this.loginHandler &&
        window.webCpu &&
        webCpu.mitt &&
        typeof webCpu.mitt.off === "function"
      ) {
        webCpu.mitt.off("loginSuccess", this.loginHandler);
      }
    } catch (e) {}
  },
  mounted: function () {
    this.lang = window.__APP_LANG__ === "en" ? "en" : "zh";
    window.addEventListener("applangchange", this.onLangChange);
    window.addEventListener("resize", this.onWindowResize);

    this.loadExamples();

    // 与 input.vue 一致：承接会话里的预设提示词（内嵌场景）与 URL 输入参数
    try {
      if (
        sessionStorage.currentPromptContent &&
        window.parent !== window
      ) {
        this.prompt = sessionStorage.currentPromptContent;
      }
    } catch (e) {}

    var urlInput = "";
    try {
      urlInput = WebTool.urlQuery(location.href, "input") || "";
    } catch (e) {}
    if (urlInput) {
      this.prompt = urlInput;
      if (WebTool.urlQuery(location.href, "auto") === "true") {
        this.$nextTick(function () {
          this.handleCreate();
        });
      }
    }

    this.initModelConfig();
    this.initSkillLists();
    var self = this;
    this.$nextTick(function () {
      if (self.$refs.promptInput) {
        self.promptBaseHeight = self.$refs.promptInput.offsetHeight;
      }
      self.resizePrompt();
    });
    this.loginHandler = this.handleLoginSuccess.bind(this);
    try {
      if (
        window.webCpu &&
        webCpu.mitt &&
        typeof webCpu.mitt.on === "function"
      ) {
        webCpu.mitt.on("loginSuccess", this.loginHandler);
      }
    } catch (e) {}
  },
  methods: {
    // —— 我的 Apps / 社区应用合集 ——
    initSkillLists: function () {
      // main.js 只有 skill.html 会写入窗口级 appName；workspace 内嵌创建器时不展示列表。
      if (!window.appName) return;
      this.listsReady = true;
      try {
        var info = JSON.parse(localStorage.userInfo || "{}");
        var role = info.role || "";
        if (Array.isArray(role)) role = role.join(" ");
        this.isPartner = String(role).indexOf("partner") !== -1;
      } catch (e) {}
      try {
        this.community.pageSize =
          WebTool.adjustSize([8, 6, 4]) || this.community.pageSize;
      } catch (e) {}
      this.loadMyApps();
      this.searchCommunityApps();
    },
    listContext: function () {
      var appAgent = window.agent || "";
      if (
        !appAgent &&
        window.webCpu &&
        webCpu.appConfig &&
        webCpu.appConfig.publishInfo
      ) {
        appAgent = webCpu.appConfig.publishInfo.folderName || "";
      }
      return {
        appAgent: appAgent,
        appName: window.appName || "appGenerator",
      };
    },
    handleLoginSuccess: function () {
      if (!this.listsReady) {
        this.initSkillLists();
        return;
      }
      this.myAppsPageSize = 5;
      this.loadMyApps();
      this.searchCommunityApps();
    },
    ensureListAdapter: function () {
      if (!window.webCpu) return null;
      var adapter = webCpu.adapter || (webCpu.adapter = {});
      var patch = {};
      if (typeof adapter.listPublishedApps !== "function") {
        patch.listPublishedApps = {
          url: (webCpu.documentPrefix || "") + "/user/getPublishedList",
          method: "get",
        };
      }
      if (typeof adapter.listMyApps !== "function") {
        patch.listMyApps = {
          url: (webCpu.documentPrefix || "") + "/user/getLoginedData",
          method: "post",
        };
      }
      if (typeof adapter.deleteDocumentData !== "function") {
        patch.deleteDocumentData = {
          url: (webCpu.documentPrefix || "") + "/user/deleteDocumentData",
          method: "post",
          dataType: "json",
        };
      }
      if (Object.keys(patch).length) webCpu.initAdapter(patch);
      return webCpu.adapter;
    },
    loadMyApps: function () {
      if (!this.listsReady || !localStorage.folderName) return;
      var adapter = this.ensureListAdapter();
      if (!adapter || typeof adapter.listMyApps !== "function") return;
      var self = this;
      var ctx = this.listContext();
      this.myAppsLoading = true;
      adapter.listMyApps(
        {
          pageSize: this.myAppsPageSize,
          condition: {
            appAgent: ctx.appAgent,
            appName: ctx.appName,
          },
        },
        function (res) {
          self.myAppsLoading = false;
          if (!res || (res.code !== 0 && res.ret !== 0)) return;
          var rows = Array.isArray(res.data) ? res.data : [];
          var stamp = Date.now();
          self.myApps = self.mapMyAppRows(rows, stamp);
          self.myAppCount =
            (res.pagination && res.pagination.total) || rows.length;
        },
        null,
        function () {
          self.myAppsLoading = false;
        }
      );
    },
    mapMyAppRows: function (rows, stamp) {
      return (rows || []).map(function (item) {
        return {
          _id: item._id || "",
          documentId: item.documentId || item._id || "",
          title: item.name || item.title || "",
          time: item.time,
          deleteConfirming: false,
          published: !!(
            item.publishStatus === true ||
            item.publishStatus === "true" ||
            item.publishStatus === 1 ||
            item.publishStatus === "1"
          ),
          image: WebTool.attachParams("/user/getDocumentImage", {
            condition: "documentId",
            documentId: item.documentId || "",
            key: "image",
            _t: stamp,
          }),
        };
      });
    },
    openMyAppsDialog: function () {
      this.myAppsDialog.visible = true;
      this.myAppsDialog.searchText = "";
      this.myAppsDialog.keyword = "";
      var self = this;
      this.$nextTick(function () {
        self.syncMyAppsDialogViewport();
      });
      this.searchMyAppsDialog();
    },
    onWindowResize: function () {
      this.syncMyAppsDialogViewport();
    },
    syncMyAppsDialogViewport: function () {
      // adjustStyle 会在窄屏给 body 加 transform 缩放；此时 el-overlay 的
      // position:fixed 以 body 为包含块，滚动后弹窗会跟着滚出视口。
      // 按缩放比把遮罩补到当前视口位置，宽高也换回画布坐标。
      var overlay = document.querySelector(".skill-my-apps-overlay");
      if (!overlay) return;
      var scale = Number(window.transformRadio) || 1;
      var scaled =
        document.body &&
        document.body.getAttribute("scaleFlag") === "true" &&
        scale > 0 &&
        scale !== 1;
      if (scaled) {
        var scrollTop =
          window.pageYOffset ||
          document.documentElement.scrollTop ||
          document.body.scrollTop ||
          0;
        overlay.style.transform =
          "translateY(" + scrollTop / scale + "px)";
        overlay.style.height = window.innerHeight / scale + "px";
      } else {
        overlay.style.transform = "";
        overlay.style.height = "";
      }
    },
    searchMyAppsDialog: function () {
      this.myAppsDialog.keyword = String(
        this.myAppsDialog.searchText || ""
      ).trim();
      this.resetMyAppsDialogQuery();
    },
    resetMyAppsDialogQuery: function () {
      this.myAppsDialog.requestId += 1;
      this.myAppsDialog.page = 0;
      this.myAppsDialog.items = [];
      this.myAppsDialog.total = 0;
      this.myAppsDialog.hasMore = false;
      this.myAppsDialog.failed = false;
      this.myAppsDialog.loading = false;
      var self = this;
      this.$nextTick(function () {
        var box = self.$refs.myAppsDialogScroll;
        if (box) box.scrollTop = 0;
      });
      this.loadMyAppsDialog(1);
    },
    clearMyAppsSearch: function () {
      this.myAppsDialog.searchText = "";
      this.searchMyAppsDialog();
    },
    closeOtherDeletePopovers: function (item) {
      (this.myAppsDialog.items || []).forEach(function (it) {
        if (it !== item) it.deleteConfirming = false;
      });
    },
    showMyAppsMessage: function (type, text) {
      if (this.$message && typeof this.$message[type] === "function") {
        this.$message[type](text);
      } else if (window.WebTool && typeof WebTool.showMask === "function") {
        WebTool.showMask(text, 2000);
      }
    },
    deleteMyApp: function (item) {
      if (!item || this.myAppsDialog.deletingId) return;
      var adapter = this.ensureListAdapter();
      if (!adapter || typeof adapter.deleteDocumentData !== "function") {
        this.showMyAppsMessage(
          "error",
          this.t("skillCreator.myAppsDeleteFail")
        );
        return;
      }
      var self = this;
      var id = item._id || item.documentId || "";
      if (!id) return;
      var key = item._id ? "_id" : "documentId";
      var query = { table: "pptItem", key: key };
      query[key] = id;
      item.deleteConfirming = false;
      this.myAppsDialog.deletingId = item.documentId || item._id || "";
      adapter.deleteDocumentData(
        query,
        function (res) {
          self.myAppsDialog.deletingId = "";
          if (!res || (res.ret !== 0 && res.code !== 0)) {
            self.showMyAppsMessage(
              "error",
              self.t("skillCreator.myAppsDeleteFail")
            );
            return;
          }
          self.showMyAppsMessage(
            "success",
            self.t("skillCreator.myAppsDeleteSuccess")
          );
          self.myAppCount = Math.max(0, (self.myAppCount || 0) - 1);
          self.resetMyAppsDialogQuery();
          self.loadMyApps();
        },
        null,
        function () {
          self.myAppsDialog.deletingId = "";
          self.showMyAppsMessage(
            "error",
            self.t("skillCreator.myAppsDeleteFail")
          );
        }
      );
    },
    loadMoreMyAppsDialog: function () {
      if (this.myAppsDialog.loading || this.myAppsDialog.failed) return;
      if (!this.myAppsDialog.hasMore) return;
      this.loadMyAppsDialog(this.myAppsDialog.page + 1);
    },
    retryMyAppsDialog: function () {
      if (this.myAppsDialog.loading) return;
      this.loadMyAppsDialog(this.myAppsDialog.page + 1);
    },
    onMyAppsDialogScroll: function (event) {
      var box =
        (event && event.currentTarget) || (event && event.target) || null;
      if (!box) return;
      var remain = box.scrollHeight - box.scrollTop - box.clientHeight;
      if (remain > 120) return;
      this.loadMoreMyAppsDialog();
    },
    escapeMyAppsSearch: function (text) {
      return String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    },
    loadMyAppsDialog: function (pageNo) {
      if (!this.listsReady || !localStorage.folderName) return;
      var adapter = this.ensureListAdapter();
      if (!adapter || typeof adapter.listMyApps !== "function") return;
      var self = this;
      var ctx = this.listContext();
      var requestId = this.myAppsDialog.requestId;
      var keyword = this.myAppsDialog.keyword;
      var condition = {
        appAgent: ctx.appAgent,
        appName: ctx.appName,
      };
      if (keyword) {
        var pattern = this.escapeMyAppsSearch(keyword);
        condition.$or = [
          { name: { $regex: pattern, $options: "i" } },
          { title: { $regex: pattern, $options: "i" } },
        ];
      }
      pageNo = Number(pageNo) || 1;
      this.myAppsDialog.loading = true;
      this.myAppsDialog.failed = false;
      adapter.listMyApps(
        {
          pageSize: this.myAppsDialog.pageSize,
          pageNo: pageNo,
          condition: condition,
        },
        function (res) {
          if (requestId !== self.myAppsDialog.requestId) return;
          self.myAppsDialog.loading = false;
          if (!res || (res.code !== 0 && res.ret !== 0)) {
            self.myAppsDialog.failed = true;
            return;
          }
          var rows = Array.isArray(res.data) ? res.data : [];
          var mapped = self.mapMyAppRows(rows, Date.now());
          self.myAppsDialog.items =
            pageNo === 1
              ? mapped
              : self.myAppsDialog.items.concat(mapped);
          self.myAppsDialog.page = pageNo;
          self.myAppsDialog.total =
            (res.pagination && res.pagination.total) ||
            self.myAppsDialog.items.length;
          self.myAppsDialog.hasMore =
            rows.length > 0 &&
            self.myAppsDialog.items.length < self.myAppsDialog.total;
        },
        null,
        function () {
          if (requestId !== self.myAppsDialog.requestId) return;
          self.myAppsDialog.loading = false;
          self.myAppsDialog.failed = true;
        }
      );
    },
    formatAppTime: function (value) {
      if (!value) return "";
      var date = new Date(value);
      if (isNaN(date.getTime())) return String(value);
      try {
        return new Intl.DateTimeFormat(this.lang === "en" ? "en-US" : "zh-CN", {
          year: "numeric",
          month: "short",
          day: "numeric",
        }).format(date);
      } catch (e) {
        return String(value);
      }
    },
    searchCommunityApps: function () {
      if (!this.listsReady) return;
      this.community.page = 1;
      this.community.hasMore = true;
      this.community.failed = false;
      this.community.appCards = [];
      this.loadCommunityApps(false);
    },
    loadMoreCommunityApps: function () {
      if (
        !this.community.hasMore ||
        this.community.loading ||
        this.community.loadingMore
      ) {
        return;
      }
      this.community.page += 1;
      this.loadCommunityApps(true);
    },
    retryCommunityApps: function () {
      if (this.community.loading || this.community.loadingMore) return;
      if (!this.community.appCards.length) {
        this.searchCommunityApps();
      } else {
        // 已翻到当前页失败时保留页码，重试同一页，避免跳过一页数据。
        this.loadCommunityApps(true);
      }
    },
    loadCommunityApps: function (append) {
      var adapter = this.ensureListAdapter();
      if (!adapter || typeof adapter.listPublishedApps !== "function") return;
      var self = this;
      var ctx = this.listContext();
      var seq = ++this.community.requestId;
      if (append) {
        this.community.loadingMore = true;
      } else {
        this.community.loading = true;
      }
      this.community.failed = false;
      var condition = {
        appAgent: ctx.appAgent,
        appName: ctx.appName,
        pageSize: this.community.pageSize,
        pageNo: this.community.page,
        sort: -1,
      };
      if (this.community.selectedOwner === "me" && localStorage.folderName) {
        condition.folderName = localStorage.folderName;
      }
      var keyword = String(this.community.searchText || "").trim();
      if (keyword) condition.name = keyword;
      adapter.listPublishedApps(
        condition,
        function (res) {
          if (seq !== self.community.requestId) return;
          self.community.loading = false;
          self.community.loadingMore = false;
          if (!res || res.ret !== 0) {
            self.community.failed = true;
            if (!append) self.community.appCards = [];
            return;
          }
          self.community.failed = false;
          var rows = Array.isArray(res.data) ? res.data : [];
          var stamp = Date.now();
          var cards = rows.map(function (item) {
            return self.decorateCommunityCard(item, stamp);
          });
          self.community.appCards = append
            ? self.community.appCards.concat(cards)
            : cards;
          self.community.total =
            typeof res.total === "number" ? res.total : cards.length;
          if (typeof res.isEnd === "boolean") {
            self.community.hasMore = !res.isEnd;
          } else if (typeof res.total === "number") {
            self.community.hasMore =
              self.community.appCards.length < res.total;
          } else {
            self.community.hasMore = rows.length >= self.community.pageSize;
          }
        },
        null,
        function () {
          if (seq !== self.community.requestId) return;
          self.community.loading = false;
          self.community.loadingMore = false;
          self.community.failed = true;
        }
      );
    },
    decorateCommunityCard: function (item, stamp) {
      var docId = item.documentId || item._id || "";
      var folderName = item.folderName || "";
      return {
        documentId: docId,
        title: item.name || item.title || "",
        author:
          item.creator || item.appOwner || this.t("skillCreator.anonymous"),
        usageCount: item.usageCount || 1,
        tag: item.tag || "",
        image: WebTool.attachParams("/user/getDocumentImage", {
          condition: "documentId",
          documentId: docId,
          key: "image",
          _t: stamp,
        }),
        avatar: folderName
          ? WebTool.attachParams("/user/getDocumentImage", {
              condition: "folderName",
              folderName: folderName,
              key: "image",
              table: "account",
              _t: stamp,
            })
          : "",
      };
    },
    openAppLink: function (card) {
      if (!card || !card.documentId) return;
      var prefix =
        window.webCpu && webCpu.documentPrefix
          ? webCpu.documentPrefix
          : location.origin;
      var url =
        prefix + "/skill.html?id=" + encodeURIComponent(card.documentId);
      if (window.parent !== window || this.api) {
        location.href = url;
      } else {
        window.open(url, "_blank");
      }
    },
    shuffleList: function (list) {
      var arr = list.slice();
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    },
    t: function (key, vars) {
      // 优先读取 main.js 注入的全局词表，未注入时回退组件内置 COPY
      var i18n = window.__I18N__ || {};
      var dict = i18n[this.lang] || this.COPY[this.lang] || this.COPY.zh;
      var str =
        dict[key] !== undefined
          ? dict[key]
          : this.COPY[this.lang] && this.COPY[this.lang][key] !== undefined
          ? this.COPY[this.lang][key]
          : this.COPY.zh[key] !== undefined
          ? this.COPY.zh[key]
          : key;
      if (vars) {
        Object.keys(vars).forEach(function (k) {
          str = str.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
        });
      }
      return str;
    },
    resizePrompt: function () {
      var el = this.$refs.promptInput;
      if (!el) return;
      el.style.height = "auto";
      var base =
        this.promptBaseHeight ||
        parseFloat(getComputedStyle(el).minHeight) ||
        132;
      var max = window.innerWidth <= 640 ? 280 : 360;
      var next = Math.max(base, Math.min(el.scrollHeight, max));
      el.style.height = next + "px";
    },
    onLangChange: function (e) {
      var next = e && e.detail && e.detail.lang === "en" ? "en" : "zh";
      if (next === this.lang) return;
      this.lang = next;
      this.loadExamples();
    },
    getExamplePool: function () {
      return this.lang === "en" ? this.EXAMPLE_POOL_EN : this.EXAMPLE_POOL_ZH;
    },
    loadExamples: function () {
      this.examples = this.getExamplePool().slice(0, 4);
    },
    refreshExamples: function () {
      var pool = this.getExamplePool();
      var seen = {};
      (this.examples || []).forEach(function (item) {
        seen[item.label] = true;
      });
      var rest = pool.filter(function (item) {
        return !seen[item.label];
      });
      if (rest.length < 4) rest = pool;
      this.examples = this.shuffleList(rest).slice(0, 4);
    },
    useExample: function (item) {
      if (!item) return;
      var sep = this.lang === "en" ? ": " : "：";
      this.prompt =
        (item.label ? item.label + sep : "") + (item.description || "");
      this.setStatus("", "info");
      var self = this;
      this.$nextTick(function () {
        self.resizePrompt();
        var el = self.$refs.promptInput;
        if (!el || typeof el.focus !== "function") return;
        el.focus();
        try {
          el.setSelectionRange(self.prompt.length, self.prompt.length);
        } catch (e) {}
      });
    },
    clearPrompt: function () {
      if (!this.prompt) return;
      this.prompt = "";
      try {
        sessionStorage.currentPromptContent = "";
      } catch (e) {}
      this.setStatus("", "info");
      var self = this;
      this.$nextTick(function () {
        self.resizePrompt();
        var el = self.$refs.promptInput;
        if (el && typeof el.focus === "function") el.focus();
      });
    },
    // —— 算力配置（承接 input.vue） ——
    initModelConfig: function () {
      var api = window.aigcInterface;
      if (!api) return;
      try {
        if (api.interface && api.interface.aigcGateway) {
          if (localStorage.apiDefaultConfig) {
            api.interface.aigcGateway.query = JSON.parse(
              localStorage.apiDefaultConfig
            );
          }
          var query = api.interface.aigcGateway.query || {};
          this.defaultModel = query.model || "";
          this.defaultPlatform = query.apiName || "";
          if (query.model) {
            this.configDialog.value.model = query.model;
          }
          if (query.apiName) {
            this.configDialog.value.apiName = query.apiName;
          }
        }
      } catch (e) {}
      if (api.adapter && typeof api.updateModelList === "function") {
        var self = this;
        api.updateModelList(function (tData) {
          if (!tData) return;
          self.configDialog.formData.priceMap =
            tData.priceMap || self.configDialog.formData.priceMap;
          self.configDialog.formData.modelMap =
            tData.modelMap || self.configDialog.formData.modelMap;
        });
      }
    },
    openConfigDialog: function () {
      var query = {};
      try {
        var api = window.aigcInterface;
        query =
          (api &&
            api.interface &&
            api.interface.aigcGateway &&
            api.interface.aigcGateway.query) ||
          {};
      } catch (e) {}
      var value = Object.assign({}, query);
      try {
        if (localStorage.apiDefaultConfig) {
          value = Object.assign(
            {},
            value,
            JSON.parse(localStorage.apiDefaultConfig)
          );
        }
      } catch (e) {}
      // priceMap 还没回来时，保留当前值，不覆盖成空
      if (value.model) {
        var item =
          (this.configDialog.formData.priceMap || {})[value.model] || {};
        value.apiName = item.from || value.apiName || "国内";
      } else if (!value.apiName) {
        value.apiName = "国外";
      }
      this.configDialog.value = value;
      this.configDialog.visible = true;
    },
    handleChangeConfig: function (prop) {
      if (prop === "apiName" && this.configDialog.value.apiName !== "custom") {
        this.configDialog.value.model = "";
      }
    },
    updateWorkflowConfig: function (query) {
      query = query || {};
      try {
        var workflow =
          (window.webCpu &&
            webCpu.appConfig &&
            webCpu.appConfig.aigcWorkflow) ||
          [];
        for (var i = 0; i < workflow.length; i++) {
          workflow[i].query = query;
        }
        localStorage.apiDefaultConfig = JSON.stringify(query);
      } catch (e) {}
    },
    confirmSelected: function () {
      var value = this.configDialog.value || {};
      var priceMap = this.configDialog.formData.priceMap || {};
      if (!value.model) {
        this.setStatus(this.t("skillCreator.configNeedModel"), "error");
        if (this.$message && typeof this.$message.warning === "function") {
          this.$message.warning(this.t("skillCreator.configNeedModel"));
        }
        return;
      }
      if (value.apiName !== "custom") {
        delete value.apiKey;
        delete value.url;
        var priceInfo = priceMap[value.model];
        if (priceInfo && priceInfo.apiName) {
          value.apiName = priceInfo.apiName;
        }
      }
      try {
        window.aigcInterface.interface.aigcGateway.query = value;
      } catch (e) {}
      this.defaultModel = value.model || this.defaultModel;
      this.defaultPlatform = value.apiName || this.defaultPlatform;
      this.updateWorkflowConfig(value);
      this.configDialog.visible = false;
    },
    // —— 创建 Skill 应用 ——
    handleCreate: function () {
      if (this.isTransforming) return;
      var text = String(this.prompt || "").trim();
      if (!text) {
        this.setStatus(this.t("skillCreator.emptyPrompt"), "error");
        this.focusPrompt();
        return;
      }
      this.isTransforming = true;
      this.lastPrompt = text;
      this.setStatus("", "info");
      this.progress = 0;
      this.progressAppReady = false;
      this.step = "waiting";
      var self = this;
      this.$nextTick(function () {
        self.startWaiting();
        try {
          window.aigcInterface.createAigcApp(
            text,
            function (id) {
              self.finishCreating(id);
            },
            null,
            function () {
              self.handleCreateError();
            }
          );
        } catch (e) {
          self.handleCreateError();
        }
      });
    },
    focusPrompt: function () {
      var self = this;
      this.$nextTick(function () {
        var el = self.$refs.promptInput;
        if (el && typeof el.focus === "function") el.focus();
      });
    },
    startWaiting: function () {
      this.progressText = this.t("skillCreator.waitingText");
      var steps = [
        this.t("skillCreator.stepAnalyze"),
        this.t("skillCreator.stepQuality"),
        this.t("skillCreator.stepTemplate"),
        this.t("skillCreator.stepPolish"),
        this.t("skillCreator.stepAssemble"),
      ];
      var tData = {
        title: this.t("skillCreator.waitTitle"),
        expectedDuration: 60 * 1000,
        enabled: true,
        showPercentInline: true,
        steps: steps,
      };
      var stepData = {};
      try {
        stepData = webCpu.attachAttribute(stepData, tData);
      } catch (e) {
        stepData = tData;
      }
      var elem = this.$refs.waitingStepArea;
      if (
        !elem ||
        !window.webCpu ||
        !webCpu.appConfig ||
        !webCpu.appConfig.generateProgressApp
      ) {
        return;
      }
      var app = webCpu.appConfig.generateProgressApp;
      app.cardName = "generateProgressPanelCard";
      app.dsl = app.dsl || {};
      app.dsl.data = app.dsl.data || {};
      app.dsl.data.content = stepData || {};
      var self = this;
      try {
        webCpu.updateView(elem, app, function () {
          self.progressAppReady = true;
        });
      } catch (e) {}
    },
    finishCreating: function (id) {
      if (!id) {
        this.handleCreateError();
        return;
      }
      this.skillId = id || "";
      this.skillTitle = "";
      this.skillIntroduce = "";
      this.skillUrl = id
        ? location.origin + "/skill.html?id=" + encodeURIComponent(id) + "&solo=true"
        : "";
      this.progress = 100;
      this.isTransforming = false;
      this.step = "result";
      this.loadSkillMeta(this.skillId);
      this.$emit("created", {
        id: this.skillId,
        url: this.shareUrl,
      });
      // 工作台（webCpu.updateView 挂载的独立组件）没有父级 $emit 监听，
      // 用 webCpu.mitt 广播一次创建完成，供工作台刷新最新工具列表。
      try {
        if (
          window.webCpu &&
          webCpu.mitt &&
          typeof webCpu.mitt.emit === "function"
        ) {
          webCpu.mitt.emit("skillCreator:created", {
            id: this.skillId,
            url: this.shareUrl,
          });
        }
      } catch (e) {}
      if (this.listsReady) {
        var listSelf = this;
        this.$nextTick(function () {
          listSelf.loadMyApps();
          listSelf.searchCommunityApps();
        });
      }
    },
    loadSkillMeta: function (id) {
      if (!id) return;
      try {
        var api = window.aigcInterface;
        var adapter = api && api.adapter;
        if (!adapter || typeof adapter.getDocumentData !== "function") return;
        var self = this;
        adapter.getDocumentData(
          { table: "pptItem", key: "documentId", documentId: id },
          function (res) {
            if (self.skillId !== id) return;
            var list = res && res.data;
            var doc = list && (Array.isArray(list) ? list[0] : list);
            if (!doc) return;
            self.skillTitle = doc.title || doc.name || "";
            self.skillIntroduce = doc.introduce || doc.description || "";
          }
        );
      } catch (e) {}
    },
    handleCreateError: function () {
      this.isTransforming = false;
      this.progressAppReady = false;
      this.progress = 0;
      this.step = "init";
      this.setStatus(this.t("skillCreator.failed"), "error");
    },
    // —— 二维码 ——
    loadQrLibrary: function () {
      if (window.QRCodeStyling) return Promise.resolve(window.QRCodeStyling);
      if (this._qrLibPromise) return this._qrLibPromise;
      var self = this;
      var prefix = String(
        (window.webCpu && webCpu.documentPrefix) || ""
      ).replace(/\/+$/, "");
      var sources = [prefix + "/common/qr-code-styling.js"];
      if (sources[0] !== "/common/qr-code-styling.js") {
        sources.push("/common/qr-code-styling.js");
      }
      var load = function (index) {
        return new Promise(function (resolve, reject) {
          if (index >= sources.length) {
            reject(new Error("QR lib load failed"));
            return;
          }
          var script = document.createElement("script");
          script.src = sources[index];
          script.async = true;
          script.onload = function () {
            if (window.QRCodeStyling) resolve(window.QRCodeStyling);
            else load(index + 1).then(resolve, reject);
          };
          script.onerror = function () {
            load(index + 1).then(resolve, reject);
          };
          document.head.appendChild(script);
        });
      };
      this._qrLibPromise = load(0).catch(function (err) {
        self._qrLibPromise = null;
        throw err;
      });
      return this._qrLibPromise;
    },
    generateQrCode: function (text) {
      if (!text) {
        this.qrCodeDataUrl = "";
        return;
      }
      var self = this;
      this.loadQrLibrary()
        .then(function (QRCodeStyling) {
          var qr = new QRCodeStyling({
            width: 256,
            height: 256,
            type: "canvas",
            data: text,
            margin: 0,
            qrOptions: { errorCorrectionLevel: "M" },
            dotsOptions: { color: "#191817", type: "square" },
            backgroundOptions: { color: "#ffffff" },
            cornersSquareOptions: { color: "#191817", type: "square" },
            cornersDotOptions: { color: "#191817", type: "square" },
          });
          return Promise.resolve(qr.getRawData("png"));
        })
        .then(function (blob) {
          if (!blob) return;
          var reader = new FileReader();
          reader.onload = function () {
            if (self.shareUrl === text) {
              self.qrCodeDataUrl = String(reader.result || "");
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(function () {});
    },
    handleCopyUrl: function () {
      var url = this.shareUrl;
      if (!url) return;
      var self = this;
      var done = function () {
        if (self.$message && typeof self.$message.success === "function") {
          self.$message.success(self.t("skillCreator.copyOk"));
        } else if (window.WebTool && typeof WebTool.showMask === "function") {
          WebTool.showMask(self.t("skillCreator.copyOk"), 2000);
        }
      };
      var fail = function () {
        if (self.$message && typeof self.$message.error === "function") {
          self.$message.error(self.t("skillCreator.copyFail"));
        } else if (window.WebTool && typeof WebTool.showMask === "function") {
          WebTool.showMask(self.t("skillCreator.copyFail"), 2000);
        }
      };
      if (window.WebTool && typeof WebTool.copyString === "function") {
        try {
          WebTool.copyString(url);
          done();
          return;
        } catch (e) {}
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(url).then(done).catch(fail);
        return;
      }
      try {
        var ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, url.length);
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        ok ? done() : fail();
      } catch (e) {
        fail();
      }
    },
    handleDownloadQrCode: function () {
      if (!this.qrCodeDataUrl) return;
      var link = document.createElement("a");
      link.href = this.qrCodeDataUrl;
      link.download = "skill-qr-" + (this.skillId || "code") + ".png";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    },
    buildSkillPageHtml: function (url, name) {
      var title = (name || "Skill")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      var safeUrl = (url || "").replace(/"/g, "&quot;");
      return [
        "<!DOCTYPE html>",
        '<html lang="zh-CN">',
        "<head>",
        '  <meta charset="UTF-8" />',
        '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        "  <title>" + title + "</title>",
        "  <style>",
        "    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }",
        "    .skill-frame { display: block; width: 100%; height: 100%; border: none; }",
        "  </style>",
        "</head>",
        "<body>",
        '  <iframe class="skill-frame" src="' + safeUrl + '" allow="clipboard-read; clipboard-write" allowfullscreen></iframe>',
        "</body>",
        "</html>",
      ].join("\n");
    },
    handleDownloadPage: function () {
      if (!this.shareUrl || this.downloadingPage) return;
      this.downloadingPage = true;
      try {
        var html = this.buildSkillPageHtml(this.shareUrl, this.skillTitle);
        var blob = new Blob([html], {
          type: "text/html;charset=utf-8",
        });
        var link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "skill-" + (this.skillId || "page") + ".html";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
      } catch (e) {
        if (this.$message && typeof this.$message.error === "function") {
          this.$message.error(this.t("skillCreator.downloadFail"));
        } else if (window.WebTool && typeof WebTool.showMask === "function") {
          WebTool.showMask(this.t("skillCreator.downloadFail"), 2000);
        }
      } finally {
        this.downloadingPage = false;
      }
    },
    handleBack: function () {
      this.resetState();
      this.step = "init";
      this.$emit("back");
    },
    resetState: function () {
      this.skillId = "";
      this.skillTitle = "";
      this.skillIntroduce = "";
      this.skillUrl = "";
      this.qrCodeDataUrl = "";
      this.isTransforming = false;
      this.progress = 0;
      this.progressAppReady = false;
      this.statusMessage = "";
      this.statusType = "info";
      this.downloadingPage = false;
    },
    setStatus: function (msg, type) {
      this.statusMessage = msg || "";
      this.statusType = type || "info";
    },
  },
};
</script>

<style scoped>

/* ============================================================
     原研哉「白与空」设计系统（仅重写样式，未改动模板与交互逻辑）
     ------------------------------------------------------------
     类名沿用 apple* 以保持模板 / :class 绑定 / 编辑锚点不变，
     此处仅替换视觉语言：
     - 纸白 #fafafc / 墨色 #1a1a1e / 淡墨 #6e6e73 / 细线 #e7e7eb
     - 标题思源宋体 + 宽字距；正文 Inter / 无衬线
     - 直角特种纸卡片；主按钮墨色水滴微光；点击 1px 下沉
     ============================================================ */
.appleRoot {
  /* 色彩令牌 */
  --apple-bg: #fafafc;
  --apple-card: #ffffff;
  --apple-text: #1a1a1e;
  --apple-text-2: #6e6e73;
  --apple-text-3: #a5a5aa;

  --apple-blue: #1a1a1e; /* 主色：松烟墨 */
  --apple-blue-hover: #2b2b31;
  --apple-blue-active: #000000;
  --apple-blue-soft: rgba(26, 26, 30, 0.04);
  --apple-blue-ring: rgba(26, 26, 30, 0.16);

  --apple-green: #1a1a1e; /* 成功态收敛为墨色 */
  --apple-green-soft: #f3f3f5;
  --apple-red: #a0554a; /* 印章朱砂，仅用于错误 */
  --apple-red-soft: #f8f3f2;

  --apple-border: #d9d9de;
  --apple-separator: #e7e7eb;
  --apple-field: #f8f8fa;
  --apple-card-border: #ebebef; /* 卡片外框（设计稿 1px solid #EBEBEF） */
  --apple-border-strong: #9999a0; /* 交互悬停时更深的描边 */
  --apple-field-hover: #f4f4f6; /* 悬停 / 选中态的纸面 */
  --apple-line-soft: #c9c9cf; /* 链接下划线等软线条 */
  --apple-card-pad-y: 60px; /* 初始化卡片上下留白（移动端收紧） */

  --apple-shadow-card: 0 20px 70px rgba(20, 20, 30, 0.055),
    0 2px 8px rgba(20, 20, 30, 0.025);
  --apple-shadow-hover: 0 10px 30px rgba(0, 0, 0, 0.13);

  /* 圆角：直角印刷感 */
  --radius-card: 0px;
  --radius-field: 0px;
  --radius-pill: 2px;
  --radius-icon: 0px;

  /* 动效 */
  --dur-fast: 0.2s;
  --dur-base: 0.3s;
  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1);

  /* 字体 */
  --font-apple: Inter, -apple-system, BlinkMacSystemFont, "Helvetica Neue",
    Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --font-serif: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong",
    serif;
}

/* ============ 根容器 & 背景（纸白画布） ============ */
.appleRoot {
  position: relative;
  width: 100%;
  min-height: 100%;
  margin: 0 auto;
  padding: 20px 24px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  font-family: var(--font-apple);
  color: var(--apple-text);
  background-color: var(--apple-bg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* 重磅特种纸卡片：如平铺于桌面的一张纸 */
.appleShell {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  background: var(--apple-card);
  border: 1px solid var(--apple-card-border);
  box-shadow: var(--apple-shadow-card);
  padding: 32px 38px 38px;
  box-sizing: border-box;
}

/* 组件可能被放在 flex 容器（如输入页 .aiGenerateArea）中：
   禁止纵向压缩，内容多少就占多少高度，避免溢出到后续区块 */
.skillCreatorRoot,
.skillCreatorRoot .appleShell,
.skillCreatorRoot .appleBody,
.skillCreatorRoot .appleStage {
  flex: none;
}

/* ============ 状态提示 ============ */
.appleNotice {
  flex: none;
  margin-bottom: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid var(--apple-separator);
  background: var(--apple-field);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

.appleNotice__icon {
  font-size: 15px;
  flex: none;
  color: var(--apple-text-2);
}

.appleNotice--success {
  color: var(--apple-text);
}
.appleNotice--success .appleNotice__icon {
  color: var(--apple-text);
}

.appleNotice--error {
  border-color: rgba(160, 85, 74, 0.22);
  background: var(--apple-red-soft);
  color: var(--apple-red);
}
.appleNotice--error .appleNotice__icon {
  color: var(--apple-red);
}

.appleNotice--info {
  color: var(--apple-text-2);
}

/* ============ 主内容区 ============ */
.appleBody {
  display: flex;
  flex-direction: column;
}

.appleStage {
  width: 100%;
  min-height: 560px; /* 三态内容区最小高度：内容少时上下居中，内容多时自然增高，顶部不被裁切 */
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 0;
  box-sizing: border-box;
}

/* ============ 卡片（内层容器：不再重复描边） ============ */
.appleCard {
  width: 100%;
  padding-top: var(--apple-card-pad-y, 60px) !important;
  padding-bottom: var(--apple-card-pad-y, 60px) !important;
}

.appleCard--result {
  width: 100%;
}

.appleCard__intro {
  margin-bottom: 26px;
}

.appleCard__intro--center {
  text-align: center;
}

/* 标题（宋体，宽字距） */
.appleTitle {
  margin: 0 0 10px;
  font-family: var(--font-serif);
  font-size: 28px;
  font-weight: 400;
  letter-spacing: 0.05em;
  line-height: 1.3;
  color: var(--apple-text);
}

.appleTitle--sm {
  font-size: 24px;
}

.appleSubtitle {
  margin: 0;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.9;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

/* ============ 文档选择区 ============ */
.appleField {
  margin-bottom: 26px;
}

.appleDropzone {
  position: relative;
  min-height: 250px;
  padding: 34px 24px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    rgba(245, 245, 248, 0.7),
    rgba(250, 250, 252, 0.4)
  );
  border: 1px dashed var(--apple-border);
  /* 微凹陷质感（设计稿：内阴影） */
  box-shadow: inset 0 1px 3px rgba(20, 20, 30, 0.03);
  cursor: pointer;
  text-align: center;
  transition: border-color 0.35s ease, background 0.35s ease,
    transform 0.35s ease, box-shadow 0.35s ease;
}

.appleDropzone:hover {
  border-color: var(--apple-border-strong);
  background: var(--apple-field-hover);
}

.appleDropzone--active {
  border-style: solid;
  border-color: var(--apple-border-strong);
  background: var(--apple-field-hover);
}

/* 点击按压：1px 下沉（触觉反馈） */
.appleDropzone:active {
  transform: translateY(1px);
}

/* 拖拽悬停：描边转实线并加深 */
.appleDropzone--dragging {
  border-style: solid;
  border-color: var(--apple-text-2);
  background: var(--apple-field-hover);
}

.appleDropzone:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

/* 纸张图标（拟物折角 + 内文线） */
.appleDropzone__glyph {
  width: 44px;
  height: 56px;
  margin-bottom: 20px;
  border: 1px solid #cfcfd4;
  background: #ffffff;
  position: relative;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.035);
}

.appleDropzone__glyph::before {
  content: "";
  position: absolute;
  right: -1px;
  top: -1px;
  width: 14px;
  height: 14px;
  border-left: 1px solid #cfcfd4;
  border-bottom: 1px solid #cfcfd4;
  background: #f6f6f8;
}

.appleDropzone__glyph::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  top: 27px;
  height: 1px;
  background: #d7d7db;
  box-shadow: 0 6px #dedee2, 0 12px #e5e5e8;
}

.appleDropzone__glyph i {
  display: none;
}

.appleDropzone__empty,
.appleDropzone__file,
.appleDropzone__parsing {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.appleDropzone__action {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 18px;
  letter-spacing: 0.05em;
  color: var(--apple-text);
}

.appleDropzone__link {
  color: var(--apple-text);
  text-decoration: underline;
  text-underline-offset: 4px;
  text-decoration-color: var(--apple-line-soft);
  text-decoration-thickness: 1px;
}

.appleDropzone__hint {
  margin: 9px 0 0;
  font-size: 12px;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
}

/* 已选文档后的下一步引导：比「重新选择」更醒目，明确生成要点击按钮 */
.appleDropzone__hint--next {
  font-size: 13px;
  color: var(--apple-text);
}

.appleDropzone__hint--fix {
  color: var(--apple-text-2);
}

.appleDropzone__row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 15px;
  color: var(--apple-text);
}

.appleDropzone__fileIcon {
  font-size: 18px;
  color: var(--apple-text-2);
}

.appleDropzone__name {
  font-weight: 500;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appleDropzone__size {
  font-size: 13px;
  color: var(--apple-text-3);
}

/* 超限文档：保留文件名与用量，同时用描边提示需要处理 */
.appleDropzone--invalid {
  border-style: solid;
  border-color: var(--apple-red);
  background: var(--apple-red-soft);
}

/* 上传限制：放进文件选择区，字号小于主提示 */
.appleDropzone__limits {
  margin: 8px 0 0;
  max-width: 460px;
  font-size: 12px;
  line-height: 1.6;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
}

/* ============ 已选文档：上传成功状态 + 文件信息（嵌在拖放区内） ============ */
/* 上传结果只做「成功 / 超限」确认，不再用进度条或百分比暗示生成进度 */
.appleUploadState {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  margin-top: 14px;
  padding: 6px 12px;
  border: 1px solid var(--apple-separator);
  background: var(--apple-field);
  font-size: 13px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  color: var(--apple-text);
}

/* 超限态嵌在已带红底的拖放区里：去掉底色与描边，只保留朱砂文字与图标 */
.appleUploadState--error {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--apple-red);
}

.appleUploadState__icon {
  font-size: 15px;
  flex: 0 0 auto;
}

.appleUploadState__text {
  text-align: left;
}

.appleDocInfo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px 8px;
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.6;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

.appleDocInfo__sep {
  color: var(--apple-text-3);
}

.appleHiddenInput {
  display: none;
}

/* ============ 按钮 ============ */
.appleBtn.el-button {
  border-radius: var(--radius-pill);
  font-family: var(--font-apple);
  font-weight: 500;
  letter-spacing: 0.1em;
  padding: 0 20px;
  height: 42px;
  font-size: 13px;
  line-height: 1;
  border-width: 1px;
  transition: background-color 0.3s ease, border-color 0.3s ease,
    color 0.3s ease, box-shadow 0.3s ease, transform 0.25s ease;
}

.appleBtn.el-button i {
  margin-right: 6px;
}

.appleBtn.el-button + .appleBtn.el-button {
  margin-left: 0;
}

/* 主按钮（墨色，水滴微光） */
.appleBtn--primary.el-button--primary {
  --el-button-bg-color: var(--apple-blue);
  --el-button-border-color: var(--apple-blue);
  --el-button-hover-bg-color: var(--apple-blue-hover);
  --el-button-hover-border-color: var(--apple-blue-hover);
  --el-button-active-bg-color: var(--apple-blue-active);
  --el-button-active-border-color: var(--apple-blue-active);
  --el-button-text-color: #ffffff;
  position: relative;
  overflow: hidden;
  height: 52px;
  letter-spacing: 0.14em;
}

.appleBtn--primary.el-button--primary::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.13);
  transform: translate(-50%, -50%);
  transition: width 0.7s ease, height 0.7s ease;
  pointer-events: none;
}

.appleBtn--primary.el-button--primary:hover::after {
  width: 420px;
  height: 420px;
}

.appleBtn--primary.el-button--primary:hover {
  background: var(--apple-blue-hover);
  border-color: var(--apple-blue-hover);
  color: #ffffff;
  box-shadow: var(--apple-shadow-hover);
}

.appleBtn--primary.el-button--primary:not(.is-disabled):active {
  background: var(--apple-blue-active);
  border-color: var(--apple-blue-active);
  transform: translateY(1px);
}

.appleBtn--primary.el-button--primary.is-disabled,
.appleBtn--primary.el-button--primary.is-disabled:hover {
  background: var(--apple-blue);
  border-color: var(--apple-blue);
  color: #ffffff;
  opacity: 0.4;
  box-shadow: none;
}

/* 次级按钮（白底细线） */
.appleBtn--secondary.el-button {
  --el-button-bg-color: transparent;
  --el-button-border-color: var(--apple-border);
  --el-button-hover-bg-color: var(--apple-field);
  --el-button-hover-border-color: var(--apple-text-3);
  --el-button-active-bg-color: var(--apple-field);
  --el-button-active-border-color: var(--apple-text-3);
  --el-button-text-color: var(--apple-text);
  background: transparent;
  color: var(--apple-text);
  border-color: var(--apple-border);
  height: 40px;
}

.appleBtn--secondary.el-button:hover {
  background: var(--apple-field);
  border-color: var(--apple-text-3);
  color: var(--apple-text);
}

.appleBtn--secondary.el-button:not(.is-disabled):active {
  transform: translateY(1px);
}

/* 链接态按钮（墨色下划线） */
.appleBtn--link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 4px;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.08em;
  text-decoration: none;
  color: var(--apple-text);
  border-bottom: 1px solid var(--apple-line-soft);
  transition: border-color 0.3s ease, transform 0.2s ease;
}

.appleBtn--link i {
  margin-right: 6px;
}

.appleBtn--link:hover {
  color: var(--apple-text);
  border-color: var(--apple-text);
}

.appleBtn--link:active {
  transform: translateY(1px);
}

/* 块级按钮（居中） */
.appleBtn--block.el-button {
  width: min(330px, 100%);
  margin: 0 auto;
  display: flex;
  justify-content: center;
}

/* 信任计费微文案（按钮正下方，淡灰小字） */
.appleTrustNote {
  max-width: 460px;
  margin: 14px auto 0;
  text-align: center;
  font-size: 12px;
  line-height: 1.7;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
  text-wrap: balance;
}

/* ============ 等待状态 ============ */
.appleWait {
  position: relative;
  width: 100%;
  height: 450px;
}

/* generateProgressApp 挂载容器：铺满等待区，供进度面板以 100% 高度渲染 */
.appleWait__app {
  width: 100%;
  height: 100%;
}

/* 加载等待提示：generateProgressApp 加载渲染前与过程中覆盖显示 */
.appleWait__loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  background: var(--apple-card);
  z-index: 5;
}

/* 加载等待提示淡出过渡 */
.appleWaitFade-enter-active,
.appleWaitFade-leave-active {
  transition: opacity 0.25s var(--ease-out);
}
.appleWaitFade-enter,
.appleWaitFade-leave-to {
  opacity: 0;
}

.appleSpinner {
  width: 40px;
  height: 40px;
  margin-bottom: 24px;
  border-radius: 50%;
  border: 1px solid var(--apple-border);
  border-top-color: var(--apple-text);
  animation: appleSpin 1s linear infinite;
}

/* 小号 spinner：用于文档解析等内嵌加载态 */
.appleSpinner--sm {
  width: 32px;
  height: 32px;
  margin-bottom: 16px;
}

@keyframes appleSpin {
  to {
    transform: rotate(360deg);
  }
}

.appleWait__title {
  margin: 0 0 8px;
  font-family: var(--font-serif);
  font-size: 22px;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: var(--apple-text);
}

.appleWait__desc {
  margin: 0 0 28px;
  font-size: 13px;
  line-height: 1.8;
  letter-spacing: 0.02em;
  color: var(--apple-text-2);
}

.appleProgress {
  width: 320px;
  max-width: 100%;
}

.appleProgress__text {
  margin: 10px 0 0;
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--apple-text-3);
}

/* ============ 结果视图 ============ */
.appleBadge {
  width: 52px;
  height: 52px;
  margin: 0 auto 16px;
  background: var(--apple-text);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 结果页头部：成功对钩 + 返回按钮组合为一体，整组居中 */
.appleResultHead {
  display: flex;
  align-items: stretch;
  justify-content: center;
  margin: 0 0 18px;
}

.appleBackBtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  margin: 0;
  padding: 0 14px;
  border: 1px solid var(--apple-border-strong);
  border-left: 0;
  border-radius: 0;
  background: transparent;
  color: var(--apple-text-2);
  font-family: var(--font-apple);
  font-size: 13px;
  line-height: 1;
  letter-spacing: 0.04em;
  white-space: nowrap;
  box-sizing: border-box;
  cursor: pointer;
  appearance: none;
  transition: color 0.2s ease, border-color 0.2s ease,
    background-color 0.2s ease;
}

.appleBackBtn i {
  font-size: 14px;
}

.appleBackBtn:hover {
  border-color: var(--apple-text);
  color: var(--apple-text);
  background: var(--apple-field);
}

.appleBackBtn:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

.appleBadge--success i {
  font-size: 26px;
}

.appleResult {
  display: flex;
  align-items: stretch;
  gap: 28px;
  margin: 32px 0;
  padding-top: 32px;
  border-top: 1px solid var(--apple-separator);
}

.appleResult__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.appleResult__side {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.appleLabel {
  display: block;
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--apple-text-3);
  text-transform: uppercase;
}

.appleUrl {
  background: var(--apple-field);
  border: 1px solid var(--apple-separator);
  padding: 14px 16px;
  font-size: 13px;
  font-family: ui-monospace, "SF Mono", "Menlo", "Monaco", monospace;
  color: var(--apple-text);
  word-break: break-all;
  user-select: all;
  margin-bottom: 16px;
  min-height: 20px;
}

.appleBtnRow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.appleBtnRow--footer {
  padding-top: 24px;
  border-top: 1px solid var(--apple-separator);
  justify-content: flex-end;
}

/* ============ 二维码 ============ */
.appleQr {
  width: 128px;
  height: 128px;
  border: 1px solid var(--apple-separator);
  padding: 8px;
  background: var(--apple-card);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
}

.appleQr__img,
.appleQr__img img {
  width: 100%;
  height: 100%;
  display: block;
}

.appleQr__empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.appleQr__empty i {
  font-size: 20px;
  color: var(--apple-text-3);
}

.appleQr__hint {
  margin-top: 10px;
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--apple-text-3);
}

/* ============ 消耗明细：点击唤起气泡浮窗 ============ */
.appleUsageWrap {
  position: relative;
  display: flex;
  justify-content: center;
  margin: 28px 0 0;
  padding-top: 22px;
  border-top: 1px solid var(--apple-separator);
}

/* 触发入口：低调的文字链接，hover 时墨色加深 */
.appleUsageTrigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px 3px;
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: var(--apple-text-2);
  font-family: var(--font-apple);
  font-size: 12px;
  letter-spacing: 0.04em;
  line-height: 1;
  cursor: pointer;
  transition: color 0.3s ease, border-color 0.3s ease;
}

.appleUsageTrigger i {
  font-size: 14px;
  line-height: 1;
}

.appleUsageTrigger:hover {
  color: var(--apple-text);
  border-bottom-color: var(--apple-text-3);
}

.appleUsageTrigger:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

/* 气泡浮窗：锚定于触发按钮下方，纸白卡片 + 指向箭头 */
.appleUsagePopover {
  position: absolute;
  z-index: 20;
  top: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
  width: 264px;
  max-width: calc(100vw - 24px);
  background: var(--apple-card);
  border: 1px solid var(--apple-separator);
  box-shadow: 0 18px 48px rgba(20, 20, 30, 0.14),
    0 2px 8px rgba(20, 20, 30, 0.06);
}

.appleUsagePopover::before {
  content: "";
  position: absolute;
  top: -6px;
  left: 50%;
  width: 12px;
  height: 12px;
  transform: translateX(-50%) rotate(45deg);
  background: var(--apple-card);
  border-left: 1px solid var(--apple-separator);
  border-top: 1px solid var(--apple-separator);
}

/* 下方空间不足时上翻：浮窗置于触发按钮上方，箭头指向下 */
.appleUsagePopover--up {
  top: auto;
  bottom: calc(100% + 10px);
}

.appleUsagePopover--up::before {
  top: auto;
  bottom: -6px;
  border-left: 0;
  border-top: 0;
  border-right: 1px solid var(--apple-separator);
  border-bottom: 1px solid var(--apple-separator);
}

.appleUsagePopover__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--apple-separator);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--apple-text);
}

.appleUsagePopover__close {
  position: relative;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.appleUsagePopover__close span {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 10px;
  height: 1px;
  background: var(--apple-text-3);
  transition: background 0.3s ease;
}

.appleUsagePopover__close span:first-child {
  transform: translate(-50%, -50%) rotate(45deg);
}

.appleUsagePopover__close span:last-child {
  transform: translate(-50%, -50%) rotate(-45deg);
}

.appleUsagePopover__close:hover span {
  background: var(--apple-text);
}

.appleUsagePopover__close:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 2px;
}

.appleUsagePopover__list {
  padding: 6px 0;
}

.appleUsagePopover__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 16px;
}

.appleUsagePopover__label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--apple-text-2);
}

.appleUsagePopover__label small {
  font-size: 9px;
  letter-spacing: 0.16em;
  color: var(--apple-text-3);
}

/* 数值：宋体 + 等宽数字，多位数纵向对齐 */
.appleUsagePopover__value {
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--apple-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* 浮窗淡入淡出（叠加 translateX 保持居中不抖） */
.appleFade-enter-active,
.appleFade-leave-active {
  transition: opacity 0.2s var(--ease-out), transform 0.2s var(--ease-out);
}

.appleFade-enter,
.appleFade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px);
}

/* ============ 视图切换过渡（纸画轴舒展） ============ */
.appleStage {
  animation: appleStageIn 0.5s var(--ease-out);
}

@keyframes appleStageIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}



/* ============ 无障碍 ============ */
.appleBtn:focus-visible {
  outline: 1px solid var(--apple-text);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .appleRoot *,
  .appleRoot *::before,
  .appleRoot *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  .appleSpinner {
    animation: none;
  }
}

/* ==========================================================================
   GOV.UK 服务设计规范适配层
   - 19px 正文、GDS 绿主按钮、白色输入面板、黄色键盘焦点
   - 直角、1px 描边、无阴影；错误 / 成功使用 GDS 红绿
   ========================================================================== */
.skillCreatorRoot {
  --gds-black: #0b0c0c;
  --gds-blue: #1d70b8;
  --gds-green: #00703c;
  --gds-green-hover: #005a30;
  --gds-green-shadow: #002d18;
  --gds-red: #d4351c;
  --gds-yellow: #ffdd00;
  --gds-grey: #f3f2f1;
  --gds-border: #b1b4b6;
  --gds-secondary: #505a5f;
  --gds-font: "GDS Transport", Arial, "Noto Sans SC", "Source Han Sans SC",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;

  --apple-bg: #ffffff;
  --apple-card: #ffffff;
  --apple-text: var(--gds-black);
  --apple-text-2: var(--gds-secondary);
  --apple-text-3: #6f777b;
  --apple-blue: var(--gds-green);
  --apple-blue-hover: var(--gds-green-hover);
  --apple-blue-active: var(--gds-green-shadow);
  --apple-blue-soft: var(--gds-grey);
  --apple-blue-ring: var(--gds-border);
  --apple-green: var(--gds-green);
  --apple-green-soft: #e8f2ec;
  --apple-red: var(--gds-red);
  --apple-red-soft: #fbe9e7;
  --apple-border: var(--gds-border);
  --apple-separator: var(--gds-border);
  --apple-field: #ffffff;
  --apple-card-border: var(--gds-border);
  --apple-border-strong: var(--gds-black);
  --apple-field-hover: var(--gds-grey);
  --apple-line-soft: var(--gds-border);
  --apple-shadow-card: none;
  --apple-shadow-hover: none;
  --font-apple: var(--gds-font);
  --font-serif: var(--gds-font);

  padding: 20px;
  background: transparent;
  color: var(--gds-black);
  font-family: var(--gds-font);
  font-size: 1.1875rem;
  line-height: 1.5;

  --el-color-primary: var(--gds-green);
  --el-color-primary-light-3: var(--gds-green-hover);
  --el-border-radius-base: 0;
  --el-border-color: var(--gds-border);
  --el-text-color-primary: var(--gds-black);
  --el-font-size-base: 1.1875rem;
  --el-component-size-large: 44px;
}

.skillCreatorRoot .appleShell {
  max-width: 760px;
  border: 0;
  box-shadow: none;
  background: transparent;
  padding: 0;
  border-radius: 0;
}

.skillCreatorRoot .appleNotice {
  margin-bottom: 20px;
  padding: 15px;
  border: 0;
  border-left: 10px solid var(--gds-border);
  background: transparent;
  color: var(--gds-black);
  font-size: 1rem;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0;
}

.skillCreatorRoot .appleNotice--success {
  border-left-color: var(--gds-green);
}

.skillCreatorRoot .appleNotice--error {
  border-left-color: var(--gds-red);
  background: transparent;
  color: var(--gds-red);
}

.skillCreatorRoot .appleNotice--info {
  border-left-color: var(--gds-blue);
}

.skillCreatorRoot .appleNotice__icon {
  color: inherit;
}

.skillCreatorRoot .appleStage {
  min-height: 420px;
}

.skillCreatorRoot .appleTitle {
  margin: 0 0 15px;
  font-family: var(--gds-font);
  font-size: 2.25rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0;
  color: var(--gds-black);
}

.skillCreatorRoot .appleTitle--sm {
  font-size: 1.75rem;
}

.skillCreatorRoot .appleField {
  margin-bottom: 20px;
  padding-top: 25px;
  paddiing-bottom: 25px;
}

.skillCreatorRoot .appleSubtitle {
  font-size: 1.1875rem;
  line-height: 1.5;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleDropzone {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  min-height: 220px;
  padding: 30px 24px;
  border: 2px dashed var(--gds-border);
  border-radius: 0;
  background: #ffffff;
  box-shadow: none;
}

.skillCreatorRoot .appleDropzone:hover,
.skillCreatorRoot .appleDropzone--active,
.skillCreatorRoot .appleDropzone--dragging {
  border-color: var(--gds-black);
  background: var(--gds-grey);
}

.skillCreatorRoot .appleDropzone:focus-visible {
  outline: 4px solid var(--gds-yellow);
  outline-offset: 0;
  box-shadow: 0 0 0 2px var(--gds-black);
}

.skillCreatorRoot .appleDropzone:active {
  transform: none;
}

.skillCreatorRoot .appleDropzone__glyph {
  margin-bottom: 16px;
  border: 1px solid var(--gds-border);
  background: #ffffff;
  box-shadow: none;
}

.skillCreatorRoot .appleDropzone__glyph::before {
  border-color: var(--gds-border);
  background: var(--gds-grey);
}

.skillCreatorRoot .appleDropzone__glyph::after {
  background: var(--gds-border);
  box-shadow: 0 6px var(--gds-border), 0 12px var(--gds-border);
}

.skillCreatorRoot .appleDropzone__action {
  font-family: var(--gds-font);
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0;
}

.skillCreatorRoot .appleDropzone__hint {
  margin-top: 8px;
  font-size: 0.875rem;
  line-height: 1.6;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleDropzone__limits {
  margin-top: 6px;
  max-width: 460px;
  font-size: 0.8125rem;
  line-height: 1.6;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleDropzone__row {
  font-size: 1.1875rem;
}

.skillCreatorRoot .appleDropzone__size {
  font-size: 1rem;
  color: var(--gds-secondary);
}

/* 超限文档与上传结果：沿用 GDS 的 1px 描边、直角与红绿语义 */
.skillCreatorRoot .appleDropzone--invalid {
  border-color: var(--gds-red);
  background: #fbe9e7;
}

.skillCreatorRoot .appleUploadState {
  padding: 6px 12px;
  font-size: 0.875rem;
  line-height: 1.5;
  letter-spacing: 0;
}

.skillCreatorRoot .appleUploadState--error {
  padding: 0;
}

.skillCreatorRoot .appleUploadState__icon {
  font-size: 1rem;
}

.skillCreatorRoot .appleDocInfo {
  gap: 4px 8px;
  margin-top: 10px;
  font-size: 0.875rem;
  line-height: 1.5;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleDropzone__hint--next {
  color: var(--gds-black);
}

.skillCreatorRoot .appleBtn.el-button {
  height: 44px;
  padding: 8px 15px 7px;
  border-width: 2px;
  border-radius: 0;
  font-family: var(--gds-font);
  font-size: 1.1875rem;
  font-weight: 400;
  letter-spacing: 0;
}

.skillCreatorRoot .appleBtn--primary.el-button--primary {
  height: 48px;
  border-color: transparent;
  background: var(--gds-green);
  color: #ffffff;
  box-shadow: 0 2px 0 var(--gds-green-shadow);
}

.skillCreatorRoot .appleBtn--primary.el-button--primary::after {
  display: none;
}

.skillCreatorRoot .appleBtn--primary.el-button--primary:hover {
  background: var(--gds-green-hover);
  border-color: var(--gds-green-hover);
  color: #ffffff;
  box-shadow: 0 2px 0 var(--gds-green-shadow);
  transform: none;
}

.skillCreatorRoot .appleBtn--primary.el-button--primary:not(.is-disabled):active {
  background: var(--gds-green-hover);
  border-color: var(--gds-green-hover);
  box-shadow: none;
  transform: none;
}

.skillCreatorRoot .appleBtn--primary.el-button--primary:focus-visible {
  background: var(--gds-yellow);
  border-color: var(--gds-yellow);
  color: var(--gds-black);
  outline: 3px solid transparent;
  outline-offset: 0;
  box-shadow: 0 2px 0 var(--gds-black);
}

.skillCreatorRoot .appleBtn--primary.el-button--primary.is-disabled,
.skillCreatorRoot .appleBtn--primary.el-button--primary.is-disabled:hover {
  background: var(--gds-grey);
  border-color: var(--gds-grey);
  color: var(--gds-secondary);
  box-shadow: none;
  opacity: 1;
}

.skillCreatorRoot .appleBtn--secondary.el-button {
  background: var(--gds-grey);
  border-color: transparent;
  color: var(--gds-black);
  box-shadow: 0 2px 0 #929191;
}

.skillCreatorRoot .appleBtn--secondary.el-button:hover {
  background: #dbdad9;
  border-color: transparent;
  color: var(--gds-black);
}

.skillCreatorRoot .appleBtn--link {
  height: 44px;
  font-size: 1.1875rem;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--gds-blue);
  text-decoration: underline;
  border-bottom: 0;
  text-underline-offset: 0.1578em;
}

.skillCreatorRoot .appleBtn--link:hover {
  color: var(--gds-blue);
  text-decoration-thickness: 3px;
}

.skillCreatorRoot .appleBtn--block.el-button {
  width: min(560px, 100%);
}

.skillCreatorRoot .appleTrustNote {
  max-width: 460px;
  margin: 12px auto 0;
  font-size: 0.875rem;
  line-height: 1.7;
  letter-spacing: 0;
  color: var(--gds-secondary);
  text-wrap: balance;
}

.skillCreatorRoot .appleWait__title {
  font-family: var(--gds-font);
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: 0;
  color: var(--gds-black);
}

.skillCreatorRoot .appleWait__desc {
  font-size: 1.1875rem;
  line-height: 1.5;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleProgress__text {
  margin-top: 10px;
  font-size: 1rem;
  letter-spacing: 0;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleLabel {
  font-size: 1rem;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleUrl {
  font-size: 1.1875rem;
  color: var(--gds-black);
  word-break: break-all;
}

.skillCreatorRoot .appleQr__hint {
  font-size: 1rem;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleUsageTrigger {
  min-height: 44px;
  font-size: 1rem;
  color: var(--gds-blue);
  text-decoration: underline;
}

.skillCreatorRoot .appleUsagePopover__head,
.skillCreatorRoot .appleUsagePopover__label {
  font-size: 1rem;
  color: var(--gds-black);
}

.skillCreatorRoot .appleUsagePopover__label small {
  font-size: 0.875rem;
  color: var(--gds-secondary);
}

.skillCreatorRoot .appleUsagePopover__value {
  font-family: var(--gds-font);
  font-size: 1.5rem;
  color: var(--gds-black);
}

.skillCreatorRoot .appleBadge {
  border-radius: 0;
  background: var(--gds-green);
  color: #ffffff;
}

.skillCreatorRoot .el-button:focus-visible {
  outline: 3px solid transparent;
  outline-offset: 0;
  background: var(--gds-yellow);
  color: var(--gds-black);
  box-shadow: 0 2px 0 var(--gds-black);
}





/* ON STAFF · 创建器 */
.appleShell { background: #f7f4ec; color: #191817; }
.appleCard,
.appleCard--result { background: #fcfaf3; }
.appleBtn, .appleBtn--primary, .appleBtn--secondary { border-radius: 0 !important; box-shadow: none !important; }
.appleBtn--primary {
  background: #c33a1e !important; border: 1px solid #c33a1e !important; color: #faf7ef !important;
}
.appleBtn--secondary {
  background: transparent !important; border: 1px solid #191817 !important; color: #191817 !important;
}
.appleDropzone {
  border: 1px dashed #cfc7b7 !important; border-radius: 0 !important; background: #fbf8f1 !important;
}
.appleDropzone:hover,
.appleDropzone--active,
.appleDropzone--dragging { border-color: #191817 !important; background: #f5efe3 !important; }
.appleLabel {
  font-family: var(--mono, "SF Mono", monospace); font-size: 12px;
  letter-spacing: .14em; color: #6e6a60;
}
.appleStage { background: transparent; }

/* ON STAFF · 超限态与禁用态（覆盖皮肤层对拖放区的 !important 规则） */
.appleShell .appleDropzone--invalid {
  border: 1px solid var(--apple-red) !important;
  background: var(--apple-red-soft) !important;
}

.skillCreatorRoot .appleBtn--primary.el-button--primary.is-disabled,
.skillCreatorRoot .appleBtn--primary.el-button--primary.is-disabled:hover {
  background: #f1ece1 !important;
  border-color: #d7cfbf !important;
  color: #6e6a60 !important;
  opacity: 1 !important;
  cursor: not-allowed !important;
  box-shadow: none !important;
}

/* 拖放区内的限制提示：纸片细线、字号略小 */
.appleShell .appleDropzone__limits,
.appleShell .appleTrustNote {
  color: #6e6a60;
}

/* 上传成功状态与文件信息：底色 / 描边沿用纸片变量，这里只补暖灰与墨色 */
.appleShell .appleDocInfo {
  color: #6e6a60;
}

.appleShell .appleDropzone__hint--next {
  color: #191817;
}


/* ON STAFF · 活字皮肤（创建器） */
.appleShell {
  --apple-bg: #f7f4ec;
  --apple-card: #fcfaf3;
  --apple-text: #191817;
  --apple-border: #ded7c7;
  --apple-card-border: #ded7c7;
  --apple-separator: #e7e1d4;
  --apple-field: #f7f4ec;
  --apple-field-hover: #efeadd;
  --apple-blue: #c33a1e;
  --apple-blue-hover: #a62f17;
  --apple-blue-active: #8c2f23;
  --apple-blue-soft: rgba(195, 58, 30, .06);
  --apple-blue-ring: rgba(195, 58, 30, .2);
  --apple-green: #191817;
  --apple-red: #c33a1e;
  --apple-red-soft: #f7e9e4;
  --apple-border-strong: #191817;
  --apple-line-soft: #c9c2b1;
  --apple-shadow-card: none;
  --apple-shadow-hover: none;
  background: #fcfaf3;
}

.appleShell h2,
.appleShell h3,
.appleShell .appleCard__title {
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", serif !important;
  font-weight: 700 !important;
  letter-spacing: .01em !important;
}

.appleShell .appleBtn--primary.el-button--primary {
  height: 48px;
  letter-spacing: .08em;
}

/* ==========================================================================
   ON STAFF · 结果窗口（创建完成）
   - 左右留白：桌面 64px、平板 40px、手机 20px，与创建 / 等待窗口同一呼吸感
   - 版式语言：宋体标题 + 等宽小标签 + 细线分隔 + 朱砂主操作，
     与首页纸片卡、登录浮窗保持一致；不再使用 GDS 蓝链接 / 绿徽章
   ========================================================================== */

/* 纸片内边距：覆盖 .appleCard 的上下 60px 与 0 左右留白。
   上下留白与「成功徽章 44 / 底部按钮 44」对齐，结果页在 675px 创建器窗口内
   不需要再出现滚动条；卡片随内容自然增高，滚动只留给外层 .generator。 */
.appleCard--result {
  width: 100%;
  box-sizing: border-box;
  padding: 40px 64px 28px !important;
}

/* 成功徽章：墨色印章 + 白色对勾（成功态收敛为墨色，朱砂只留给主操作） */
.skillCreatorRoot .appleCard--result .appleBadge {
  width: 48px;
  height: 48px;
  margin: 0 auto 18px;
  background: #191817;
  color: #faf7ef;
}

.skillCreatorRoot .appleCard--result .appleResultHead .appleBadge {
  width: 44px;
  height: 44px;
  margin: 0;
}

/* 对勾用内联 SVG 绘制：不依赖图标字体，跨页面渲染更稳定 */
.appleCard--result .appleBadge__check {
  display: block;
  width: 24px;
  height: 24px;
}

/* 标题与一句话描述 */
.skillCreatorRoot .appleCard--result .appleCard__intro {
  margin-bottom: 28px;
}

.skillCreatorRoot .appleCard--result .appleTitle {
  margin: 0 0 10px;
  font-size: 26px;
  line-height: 1.35;
  letter-spacing: .02em;
}

.skillCreatorRoot .appleCard--result .appleSubtitle {
  max-width: 460px;
  margin: 0 auto;
  font-size: 15px;
  line-height: 1.8;
  letter-spacing: .02em;
  color: #6e6a60;
}

/* URL + 二维码：上下留白收紧，左右与卡片内边距对齐 */
.skillCreatorRoot .appleCard--result .appleResult {
  margin: 0;
  padding-top: 28px;
  gap: 32px;
}

/* 小标签：等宽、疏字距，作为分区的「栏目名」 */
.skillCreatorRoot .appleCard--result .appleLabel {
  margin-bottom: 10px;
  font-family: "SF Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas,
    monospace;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: .14em;
  color: #6e6a60;
}

/* 访问地址：纸面浅凹，等宽字展示 */
.skillCreatorRoot .appleCard--result .appleUrl {
  margin-bottom: 18px;
  padding: 12px 14px;
  border: 1px solid #e7e1d4;
  background: #f7f4ec;
  font-size: 14px;
  line-height: 1.6;
  color: #191817;
}

/* 二维码：纸白底、细线框，不再继承 GDS 的字号 */
.skillCreatorRoot .appleCard--result .appleQr {
  width: 128px;
  height: 128px;
  padding: 8px;
  border: 1px solid #e7e1d4;
  background: #ffffff;
}

.skillCreatorRoot .appleCard--result .appleQr__hint {
  margin-top: 10px;
  font-size: 12px;
  letter-spacing: .04em;
  color: #6e6a60;
}

/* 按钮：结果页统一为 44px / 15px，与创建窗口保持同一触感 */
.skillCreatorRoot .appleCard--result .appleBtn.el-button {
  height: 44px;
  padding: 0 18px;
  font-size: 15px;
  letter-spacing: .04em;
}

.skillCreatorRoot .appleCard--result .appleBtn--primary.el-button--primary {
  height: 44px;
  letter-spacing: .08em;
}

.skillCreatorRoot .appleCard--result .appleBtn--primary.el-button--primary:hover {
  background: #a62f17 !important;
  border-color: #a62f17 !important;
}

.skillCreatorRoot .appleCard--result .appleBtn--secondary.el-button {
  background: transparent;
  border-color: #191817;
  color: #191817;
}

.skillCreatorRoot .appleCard--result .appleBtn--secondary.el-button:hover {
  background: #efeadd;
  border-color: #191817;
  color: #191817;
}

/* 链接态按钮：墨色文字，下划线只由内层 span 的伪元素绘制一条；
   不用 border-bottom / text-decoration，避免叠加出第二条线 */
.skillCreatorRoot .appleCard--result .appleBtn--link {
  height: 44px;
  padding: 0 2px;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: .04em;
  color: #191817;
  border-bottom: 0;
  text-decoration: none;
}

.skillCreatorRoot .appleCard--result .appleBtn--link:hover {
  color: #191817;
}

/* 打开预览 / 查看本次消耗：共用一条下划线，hover 加粗并加深为墨色 */
.skillCreatorRoot .appleCard--result .appleBtn__label,
.skillCreatorRoot .appleCard--result .appleUsageTrigger span {
  position: relative;
  text-decoration: none;
}

.skillCreatorRoot .appleCard--result .appleBtn__label::after,
.skillCreatorRoot .appleCard--result .appleUsageTrigger span::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 4px);
  height: 1px;
  background: rgba(25, 24, 23, .28);
  transition: height .18s var(--ease-out),
    background-color .18s var(--ease-out);
  pointer-events: none;
}

.skillCreatorRoot .appleCard--result .appleBtn--link:hover .appleBtn__label::after,
.skillCreatorRoot .appleCard--result .appleUsageTrigger:hover span::after {
  height: 2px;
  background: #191817;
}

/* 消耗明细入口：与标签同一档小字，弱化为辅助信息 */
.skillCreatorRoot .appleCard--result .appleUsageWrap {
  margin: 0;
  padding: 18px 0 20px;
}

.skillCreatorRoot .appleCard--result .appleUsageTrigger {
  min-height: 36px;
  border: 0;
  text-decoration: none;
  font-size: 13px;
  letter-spacing: .04em;
  color: #6e6a60;
  transition: color .18s var(--ease-out);
}

.skillCreatorRoot .appleCard--result .appleUsageTrigger:hover {
  color: #191817;
}

/* 底部操作：右对齐、细线上分隔，与上方信息区留出呼吸 */
.skillCreatorRoot .appleCard--result .appleBtnRow--footer {
  justify-content: flex-end;
  gap: 12px;
  padding-top: 22px;
}

/* 平板：卡片开始收窄，留白同步收小，避免 URL 列被挤成多行。
   与下方的手机断点写成互斥区间：webCpu 的样式处理会把同条件的
   @media 合并到首次出现的位置，若两段重叠，780px 的规则可能压过 640px。 */


/* ==========================================================================
   Skill 创建器：需求输入区（沿用「白与空 / ON STAFF」纸片语言）
   ========================================================================== */
.skillInitCard {
  width: 100%;
  box-sizing: border-box;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
  padding-left: 32px !important;
  padding-right: 32px !important;
}

.skillIntro { margin-bottom: 24px; }

.skillKicker {
  display: inline-block;
  margin-bottom: 12px;
  font-family: "SF Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  font-size: 11px;
  letter-spacing: 0.2em;
  color: #6e6a60;
}

.skillPromptField { margin-bottom: 22px; }

.skillFieldHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.skillFieldHead .appleLabel { margin-bottom: 0; }

.skillCounter {
  font-family: "SF Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  font-size: 12px;
  letter-spacing: 0.06em;
  color: #6e6a60;
}
.skillCounterUnit { margin-left: 3px; font-size: 11px; }

/* 输入 + 操作条：同一张纸、同一个外框，按钮收在输入框底部 */
.skillComposer {
  display: flex;
  flex-direction: column;
  border: 1px solid #cfc7b7;
  border-radius: 0;
  background: #fbf8f1;
  transition: border-color 0.2s ease, background-color 0.2s ease,
    box-shadow 0.2s ease;
}
.skillComposer:hover { border-color: #b8ab92; }
.skillComposer:focus-within {
  border-color: #b8ab92;
  background: #fffdf8;
  box-shadow: 0 0 0 2px rgba(195, 58, 30, 0.16);
}

.skillTextarea {
  display: block;
  width: 100%;
  min-height: 132px;
  box-sizing: border-box;
  margin: 0;
  padding: 16px 18px 6px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #191817;
  font-family: var(--font-apple);
  font-size: 16px;
  line-height: 1.8;
  letter-spacing: 0.01em;
  resize: none;
  outline: none;
  overflow-y: auto;
  scrollbar-width: thin;
}
.skillTextarea::placeholder { color: #99917f; }
.skillTextarea:focus,
.skillTextarea:focus-visible {
  outline: none;
  outline-offset: 0;
  box-shadow: none;
  background-color: transparent;
  color: #191817;
}

.skillFieldHint {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.7;
  letter-spacing: 0.01em;
  color: #6e6a60;
}

.skillExamples { margin-bottom: 22px; }

.skillExamplesHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.skillExamplesHead .appleLabel { margin-bottom: 0; }

.skillRefresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: #6e6a60;
  font-family: inherit;
  font-size: 12px;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: color 0.18s ease;
}
.skillRefresh i { font-size: 12px; }
.skillRefresh:hover { color: #191817; }
.skillRefresh:focus-visible { outline: 1px solid #191817; outline-offset: 3px; }

.skillExampleGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.skillExample {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 14px;
  border: 1px solid #e7e1d4;
  border-radius: 0;
  background: #fbf8f1;
  color: #191817;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
.skillExample:hover { border-color: #191817; background: #f5efe3; }
.skillExample:focus-visible { outline: 1px solid #191817; outline-offset: 2px; }
.skillExampleLabel {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.01em;
  line-height: 1.4;
}
.skillExampleDesc {
  font-size: 12px;
  line-height: 1.6;
  color: #6e6a60;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* 操作条：与文本域同框，贴底排列；空输入时只留下生成按钮 */
.skillComposerBar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 2px 14px 12px;
}

.skillComposerTools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
}

.skillClearBtn,
.skillModelBtn {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 44px;
  padding: 0 12px;
  box-sizing: border-box;
  border: 1px solid #cfc7b7;
  border-radius: 0;
  background: transparent;
  color: #191817;
  font-family: inherit;
  font-size: 13px;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
.skillClearBtn:hover,
.skillModelBtn:hover { border-color: #191817; background: #efeadd; }
.skillClearBtn:focus-visible,
.skillModelBtn:focus-visible { outline: 1px solid #191817; outline-offset: 2px; }
.skillClearBtn i,
.skillModelBtn i { font-size: 13px; }
.skillModelBtn { flex: 0 1 auto; min-width: 0; }
.skillModelBtnLabel { color: #6e6a60; flex: none; }
.skillModelName {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.skillSubmitBtn { flex: 0 0 auto; margin-left: auto !important; }
.skillCreatorRoot .skillSubmitBtn.el-button {
  height: 44px;
  padding: 8px 16px 7px;
  font-size: 15px;
}
.skillSubmitBtn.el-button i { font-size: 14px; }
.skillSubmitBtnText--compact { display: none; }

/* 结果页：本次创建需求 */
.applePromptQuote {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--apple-separator);
}
.applePromptQuote .appleLabel { margin-bottom: 8px; }
.applePromptQuoteText {
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
  letter-spacing: 0.01em;
  color: #6e6a60;
  white-space: pre-wrap;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.skillConfigLabel { white-space: nowrap; }
.skillConfigValue { color: #191817; }
.skillConfigUnit { margin-left: 4px; color: #6e6a60; }

/* ==========================================================================
   skill.html 页面外壳：与 agent.html（inputFile.vue）保持一致
     纸底 #f7f4ec + 噪点 / 朱砂短线 + 宋体首屏 / 创建器卡片与列表的节奏
   ========================================================================== */
.skillCreatorRoot.skillCreatorPage {
  padding: 0 0 72px;
  background-color: #f7f4ec;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='.07'/%3E%3C/svg%3E");
  background-size: 160px 160px;
}

.skillHero {
  width: 100%;
  box-sizing: border-box;
  padding: clamp(40px, 8.5vw, 104px) 24px clamp(24px, 4vw, 48px);
  color: #191817;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  text-align: center;
}
.skillHero::before {
  content: "";
  display: block;
  width: 28px;
  height: 1px;
  margin: 0 auto 22px;
  background: #c33a1e;
}
.skillHeroTitle {
  max-width: 900px;
  margin: 0 auto;
  color: #191817;
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong",
    serif;
  font-size: clamp(2rem, 4vw, 3.25rem);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.005em;
  text-wrap: balance;
}
.skillHeroSubtitle {
  max-width: 620px;
  margin: 18px auto 0;
  color: #6e6a60;
  font-size: 16px;
  font-weight: 400;
  line-height: 1.9;
  letter-spacing: 0;
  text-wrap: balance;
}
.skillCreatorRoot.skillCreatorPage .appleShell {
  width: calc(100% - 80px);
  margin-top: 20px;
}

/* ==========================================================================
   Skill 创建器下方：我的 Apps / 社区应用合集
   结构与 agent.html 的 inputFile.vue 一致，沿用当前「纸片 / 朱砂 / 宋体」语言
   ========================================================================== */
.skillAppsArea {
  flex: none;
  width: 100%;
  max-width: 1080px;
  margin: 72px auto 0;
  padding: 56px 24px 0;
  box-sizing: border-box;
  border-top: 1px solid #ded7c7;
  color: #191817;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
}

.skillAppsHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
}

.skillSectionKicker {
  margin: 0;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI",
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.14em;
  color: #a6a196;
  text-transform: uppercase;
}
.skillMyAppsArea .skillSectionKicker::before {
  content: "";
  display: inline-block;
  width: 16px;
  height: 1px;
  margin-right: 10px;
  vertical-align: middle;
  background: #c33a1e;
}

.skillMyMoreCard {
  justify-content: center;
  text-align: center;
}
.skillMyMoreLabel {
  color: #191817;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.skillMyMoreCard:hover .skillMyMoreLabel { color: #c33a1e; }

.skillMyGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 24px;
}

.skillMyCard {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-width: 0;
  min-height: 72px;
  padding: 16px;
  box-sizing: border-box;
  border: 1px solid #ded7c7;
  border-radius: 0;
  background: #fcfaf3;
  color: #191817;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
.skillMyCard:hover { border-color: #191817; background: #efeadd; }
.skillMyCard:focus-visible { outline: 1px solid #191817; outline-offset: 2px; }

.skillMyCardIcon {
  display: block;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  overflow: hidden;
  border: 1px solid #ded7c7;
  background: #fbf8f1;
}
.skillMyCardImg { display: block; width: 100%; height: 100%; }
.skillMyCardImg .el-image__inner { object-fit: contain; }

.skillMyCardBody {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.skillMyCardTitle {
  overflow: hidden;
  color: #191817;
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", serif;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.skillMyCardTime {
  overflow: hidden;
  color: #6e6a60;
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skillMyDialogCard {
  gap: 0;
  padding: 0;
  cursor: default;
}
.skillMyDialogCardOpen {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 16px 4px 16px 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.skillMyDialogCardOpen:focus-visible {
  outline: 1px solid #191817;
  outline-offset: 2px;
}
.skillMyCardMeta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-width: 0;
}
.skillMyCardStatus {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  padding: 1px 6px;
  border: 1px solid #d9d2c2;
  background: #fbf8f1;
  color: #6e6a60;
  font-family: inherit;
  font-size: 11px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0.03em;
  white-space: nowrap;
}
.skillMyCardStatus::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #a6a196;
}
.skillMyCardStatus.is-published {
  border-color: #b6c9b7;
  background: #f1f7f1;
  color: #2f6f4d;
}
.skillMyCardStatus.is-published::before { background: #2f7a4e; }

.skillMyDialogDelete {
  display: inline-flex;
  align-items: center;
  flex: none;
  align-self: stretch;
  margin-right: 0;
  padding: 0 12px;
  border: 0;
  border-left: 1px solid #e8dfcf;
  background: transparent;
  color: #8e4a3b;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.2s ease, background-color 0.2s ease;
}
.skillMyDialogDelete:hover { color: #c33a1e; background: #f7efe7; }
.skillMyDialogDelete:disabled {
  color: #a6a196;
  cursor: default;
  text-decoration: none;
}
.skillMyDialogDelete:focus-visible {
  outline: 1px solid #191817;
  outline-offset: 2px;
}

/* 「更多我的 Apps」对话框：服务端分页，滚动到底部再加载下一批 */
.skill-my-apps-dialog { max-width: calc(100% - 24px); }
.skill-my-apps-dialog .el-dialog__body { padding-top: 8px; }

.skillMyDialogBody { min-height: 180px; }

.skillMyDialogSearchRow {
  display: flex;
  align-items: stretch;
  margin-bottom: 14px;
}
.skillCommunitySearch.skillMyDialogSearch {
  flex: 1 1 auto;
  width: auto;
  max-width: none;
  margin: 0;
}
.skillMyDialogSearchBtn {
  flex: none;
  min-width: 68px;
  padding: 0 16px;
  border: 0;
  border-left: 1px solid #c9c2b1;
  border-radius: 0;
  background: #191817;
  color: #fcfaf3;
  font-family: inherit;
  font-size: 14px;
  line-height: 1;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}
.skillMyDialogSearchBtn:hover { background: #33312d; }
.skillMyDialogSearchBtn:focus-visible {
  outline: 1px solid #191817;
  outline-offset: 2px;
}

.skillMyDialogScroll {
  max-height: min(50vh, 360px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding-right: 4px;
}

.skillMyDialogGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  padding: 2px;
  box-sizing: border-box;
}

.skillMyDialogState {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 180px;
  color: #6e6a60;
  font-size: 14px;
  line-height: 1.6;
  text-align: center;
}
.skillMyDialogState--error { color: #a83a1e; }

.skillMyDialogRetry {
  padding: 0;
  border: 0;
  background: transparent;
  color: #191817;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}
.skillMyDialogRetry:hover { color: #c33a1e; }
.skillMyDialogRetry:focus-visible {
  outline: 1px solid #191817;
  outline-offset: 2px;
}

.skillMyDialogFoot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 16px 0 0;
  color: #6e6a60;
  font-size: 13px;
  line-height: 1.6;
  text-align: center;
}

.skillCommunityHead { margin-bottom: 4px; }
.skillCommunityTitle {
  margin: 0 0 10px;
  color: #191817;
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", serif;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: 0.01em;
}
.skillCommunitySub {
  margin: 0 0 32px;
  padding: 6px 0 18px;
  color: #6e6a60;
  font-size: 15px;
  line-height: 1.7;
  letter-spacing: 0.01em;
}

.skillCommunitySearchRow {
  display: flex;
  margin: 0 0 24px;
}
.skillCommunitySearch {
  display: flex;
  align-items: stretch;
  width: 100%;
  max-width: 520px;
  min-height: 44px;
  box-sizing: border-box;
  border: 1px solid #c9c2b1;
  background: #fcfaf3;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.skillCommunitySearch:hover,
.skillCommunitySearch:focus-within {
  border-color: #b8ab92;
  box-shadow: 0 0 0 2px rgba(195, 58, 30, 0.12);
}

.skillCreatorRoot .skillCommunitySearch .el-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 44px;
}
.skillCreatorRoot .skillCommunitySearch .el-input__wrapper {
  height: 44px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.skillCreatorRoot .skillCommunitySearch .el-input__wrapper:hover,
.skillCreatorRoot .skillCommunitySearch .el-input__wrapper.is-focus,
.skillCreatorRoot .skillCommunitySearch .el-input__wrapper:focus-within {
  box-shadow: none;
}
.skillCreatorRoot .skillCommunitySearch .el-input__inner {
  height: 44px;
  color: #191817;
  font-family: inherit;
  font-size: 14px;
  letter-spacing: 0.01em;
}
.skillCreatorRoot .skillCommunitySearch .el-input__inner::placeholder {
  color: #a6a196;
}
.skillCreatorRoot .skillCommunitySearch .el-input__prefix {
  color: #6e6a60;
  font-size: 14px;
}

.skillCreatorRoot .skillCommunityOwner {
  flex: 0 0 132px;
  width: 132px;
  height: 44px;
}
.skillCreatorRoot .skillCommunityOwner .el-select__wrapper {
  height: 44px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 0;
  border-left: 1px solid #ded7c7;
  background: transparent;
  box-shadow: none;
}
.skillCreatorRoot .skillCommunityOwner .el-select__wrapper.is-focused,
.skillCreatorRoot .skillCommunityOwner .el-select__wrapper:focus-within {
  box-shadow: none;
}
.skillCreatorRoot .skillCommunityOwner .el-select__placeholder {
  color: #191817;
  font-size: 13px;
}

.skillCommunityState {
  margin: 12px 0;
  color: #6e6a60;
  font-size: 13px;
  line-height: 1.6;
  letter-spacing: 0.06em;
  text-align: center;
}
.skillCommunityState--error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.skillCommunityRetry {
  padding: 0;
  border: 0;
  background: transparent;
  color: #191817;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  letter-spacing: 0.02em;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}
.skillCommunityRetry:hover { color: #c33a1e; }
.skillCommunityRetry:focus-visible {
  outline: 1px solid #191817;
  outline-offset: 2px;
}
.skillCommunityEmpty {
  position: relative;
  padding: 46px 0 22px;
  color: #a6a196;
  font-size: 13px;
  line-height: 1.5;
  letter-spacing: 0.08em;
  text-align: center;
}
.skillCommunityEmpty::before {
  content: "";
  position: absolute;
  left: 50%;
  top: 22px;
  width: 140px;
  height: 1px;
  margin-left: -70px;
  background: #ded7c7;
}

.skillCommunityGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 24px;
  align-items: stretch;
}

.skillAppCard {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid #ded7c7;
  border-radius: 0;
  background: #fcfaf3;
  color: #191817;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
.skillAppCard:hover { border-color: #191817; background: #fcfaf3; }
.skillAppCard:focus-visible { outline: 1px solid #191817; outline-offset: 2px; }

.skillAppCover {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: #efeadd;
}
.skillAppCoverImg { display: block; width: 100%; height: 100%; }
.skillAppCoverImg .el-image__inner { object-fit: contain; }
.skillAppCoverFallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #a6a196;
  font-size: 22px;
}
.skillAppTag {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 3px 8px;
  border: 1px solid #ded7c7;
  background: #fcfaf3;
  color: #191817;
  font-size: 11px;
  line-height: 1.4;
  letter-spacing: 0.04em;
}

.skillAppBody {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 14px 16px;
}
.skillCreatorRoot .skillAppAvatar {
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  border: 1px solid #ded7c7;
  border-radius: 0;
  background: #efeadd;
  color: #6e6a60;
  font-family: inherit;
  font-size: 13px;
  line-height: 36px;
}
.skillAppMeta {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.skillAppTitle {
  display: block;
  overflow: hidden;
  color: #191817;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.skillAppSub {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  color: #6e6a60;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}
.skillAppAuthor {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.skillAppSub > span:last-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.skillAppDot { flex: none; }

.skillCommunityFoot {
  display: flex;
  justify-content: center;
  padding: 26px 0 6px;
}
.skillCommunityMore {
  padding: 4px 2px;
  border: 0;
  background: transparent;
  color: #191817;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  letter-spacing: 0.02em;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}
.skillCommunityMore:hover { color: #c33a1e; }
.skillCommunityMore:disabled {
  color: #a6a196;
  cursor: default;
  text-decoration: none;
}
.skillCommunityMore:focus-visible {
  outline: 1px solid #191817;
  outline-offset: 2px;
}
.skillCommunityEnd {
  color: #a6a196;
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.06em;
}

@media (min-width: 641px) and (max-width: 780px) {
  .appleCard--result {
    padding: 40px 40px 32px !important;
  }

  .skillCreatorRoot .appleCard--result .appleResult {
    gap: 26px;
  }
}

/* 手机：创建 / 等待 / 结果三态的移动端布局。
   WebTool.css2json 对同名 @media 只保留最后一块，因此所有 640px
   规则集中在这里，避免被后面的桌面样式覆盖。 */
@media (max-width: 640px) {
  .appleRoot {
    padding: 12px;
    -webkit-tap-highlight-color: transparent;
  }
  .appleShell {
    padding: 22px 18px 24px;
  }
  /* 移动端改为自然流式布局，取消桌面端的固定内容区高度 */
  .appleStage {
    height: auto; /* 覆盖桌面端固定 560px，避免结果态内容溢出重叠 */
    min-height: 0;
    padding: 0;
  }
  .appleTitle {
    font-size: 23px;
  }
  .appleTitle--sm {
    font-size: 21px;
  }
  .appleDropzone {
    min-height: 200px;
    padding: 26px 16px;
  }
  .appleDropzone__action {
    font-size: 16px;
  }
  .appleDropzone__row {
    flex-wrap: wrap;
    justify-content: center;
  }
  .appleDropzone__name {
    max-width: 180px;
  }
  /* 结果视图：上下堆叠，二维码居中并加分隔线 */
  .appleResult {
    flex-direction: column;
    gap: 24px;
    margin: 24px 0;
    padding-top: 24px;
  }
  .appleResult__side {
    width: 100%;
    padding-top: 24px;
    border-top: 1px solid var(--apple-separator);
  }
  .appleResult__main .appleBtnRow .appleBtn {
    flex: 1 1 auto;
    justify-content: center;
  }
  .appleBadge {
    width: 48px;
    height: 48px;
  }
  .appleQr {
    width: 136px;
    height: 136px;
  }
  /* 消耗明细入口：移动端上边距略收紧 */
  .appleUsageWrap {
    margin-top: 20px;
    padding-top: 18px;
  }
  .appleUsagePopover {
    width: 240px;
  }
  /* 底部操作按钮：纵向铺满，触控友好 */
  .appleBtnRow--footer {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }
  .appleBtnRow--footer .appleBtn {
    width: 100%;
    justify-content: center;
  }
  .skillCreatorRoot {
    padding: 15px;
  }

  .skillCreatorRoot .appleShell {
    padding: 20px 15px;
    border: 0;
  }

  .skillCreatorRoot .appleStage {
    min-height: 420px;
  }

  .skillCreatorRoot .appleTitle {
    font-size: 2rem;
  }
  /* 初始化卡片收紧上下留白，让标题与上传区间距更自然 */
  .skillCreatorRoot {
    --apple-card-pad-y: 8px;
    padding: 12px;
  }

  /* 外壳也融入页面，避免在卡片之外再出现一层纸片底 */
  .skillCreatorRoot .appleShell {
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
  }

  /* 移动端内容卡片直接融入页面，不再显示边框、阴影与背景 */
  .skillCreatorRoot .appleCard,
  .skillCreatorRoot .appleCard--result {
    background: transparent;
    border: 0;
    box-shadow: none;
  }

  .skillCreatorRoot .appleStage {
    min-height: 0;
  }

  .skillCreatorRoot .appleField {
    padding-top: 0;
    margin-bottom: 16px;
  }

  .skillCreatorRoot .appleNotice {
    margin-bottom: 12px;
    padding: 10px 12px;
    border-left-width: 6px;
    font-size: 0.875rem;
    line-height: 1.5;
  }

  .skillCreatorRoot .appleDropzone {
    min-height: 220px;
    padding: 26px 18px;
  }

  .skillCreatorRoot .appleDropzone__glyph {
    margin-bottom: 14px;
  }

  .skillCreatorRoot .appleDropzone__row {
    flex-wrap: wrap;
    font-size: 1rem;
  }

  .skillCreatorRoot .appleDropzone__name {
    max-width: 220px;
  }

  .skillCreatorRoot .appleDropzone__size {
    font-size: 0.875rem;
  }

  .skillCreatorRoot .appleUploadState {
    padding: 5px 10px;
    font-size: 0.8125rem;
  }

  .skillCreatorRoot .appleUploadState--error {
    padding: 0;
  }

  .skillCreatorRoot .appleDocInfo {
    font-size: 0.8125rem;
  }

  .appleCard--result {
    padding: 30px 20px 26px !important;
  }

  .skillCreatorRoot .appleCard--result .appleCard__intro {
    margin-bottom: 22px;
  }

  .appleResultHead {
    margin-bottom: 16px;
  }

  .appleBackBtn {
    height: 44px;
    margin: 0;
    padding: 0 12px;
    gap: 4px;
    font-size: 12px;
  }

  .appleBackBtn i {
    font-size: 12px;
  }

  .skillCreatorRoot .appleCard--result .appleTitle {
    font-size: 22px;
  }

  .skillCreatorRoot .appleCard--result .appleSubtitle {
    font-size: 14px;
    line-height: 1.7;
  }

  .skillCreatorRoot .appleCard--result .appleResult {
    flex-direction: column;
    gap: 22px;
    margin: 0;
    padding-top: 22px;
  }

  .skillCreatorRoot .appleCard--result .appleResult__main {
    width: 100%;
  }

  /* 移动端不展示二维码，避免占据整屏高度 */
  .skillCreatorRoot .appleCard--result .appleResult__side {
    display: none;
  }

  /* 二维码展示区隐藏后，对应的下载按钮也一并隐藏 */
  .skillCreatorRoot .appleCard--result .appleQrDownloadBtn {
    display: none;
  }

  .skillCreatorRoot .appleCard--result .appleResult__main .appleBtnRow .appleBtn {
    flex: 1 1 auto;
    justify-content: center;
  }

  .skillCreatorRoot .appleCard--result .appleUrl {
    font-size: 13px;
  }

  .skillCreatorRoot .appleCard--result .appleQr {
    width: 120px;
    height: 120px;
  }

  .skillCreatorRoot .appleCard--result .appleUsageWrap {
    padding: 16px 0 18px;
  }

  .skillCreatorRoot .appleCard--result .appleBtnRow--footer {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding-top: 18px;
  }

  .skillCreatorRoot .appleCard--result .appleBtnRow--footer .appleBtn {
    width: 100%;
    justify-content: center;
  }

  .skillCreatorRoot .appleCard--result .appleBtn.el-button {
    height: 44px;
    font-size: 15px;
  }

  /* Skill 创建器：移动端输入区 */
  .skillInitCard {
    box-sizing: border-box;
    padding-top: 0 !important;
    padding-bottom: 0 !important;
    padding-left: 16px !important;
    padding-right: 16px !important;
  }
  .skillIntro { margin-bottom: 18px; }
  .skillFieldHead { margin-bottom: 8px; }
  .skillTextarea {
    min-height: 118px;
    padding: 13px 14px 4px;
    font-size: 16px;
    line-height: 1.7;
  }
  .skillFieldHint { font-size: 12px; line-height: 1.7; }
  .skillExampleGrid { grid-template-columns: 1fr; gap: 8px; }
  .skillExample { padding: 10px 12px; }
  .skillExampleDesc { -webkit-line-clamp: 2; }
  /* 移动端也保持一行：清空 / 算力在左，生成在右 */
  .skillComposerBar { gap: 8px; padding: 2px 10px 10px; }
  .skillComposerTools { gap: 6px; }
  .skillClearBtn,
  .skillModelBtn { height: 44px; padding: 0 9px; gap: 4px; font-size: 12px; }
  .skillModelName { max-width: 160px; }
  .skillCreatorRoot .skillSubmitBtn.el-button {
    height: 44px;
    padding: 8px 12px 7px;
    font-size: 14px;
  }
  .skillSubmitBtnText--full { display: none; }
  .skillSubmitBtnText--compact { display: inline; }
  .applePromptQuote { margin-top: 16px; padding-top: 16px; }
  /* 与 agent.html 对齐：页面外壳、首屏与创建器宽度 */
  .skillCreatorRoot.skillCreatorPage { padding: 0 0 32px; }
  .skillHero { padding: 30px 20px 24px; }
  .skillHeroTitle {
    font-size: 24px;
    line-height: 1.32;
    letter-spacing: -0.02em;
  }
  .skillHeroSubtitle {
    margin-top: 10px;
    font-size: 14px;
    line-height: 1.7;
  }
  .skillCreatorRoot.skillCreatorPage .appleShell {
    width: calc(100% - 56px);
    margin-top: 12px;
  }
  /* Skill 创建器下方：我的 Apps / 社区应用合集 */
  .skillAppsArea { margin-top: 48px; padding: 36px 16px 0; }
  .skillAppsHead { margin-bottom: 18px; }
  .skillMyGrid { grid-template-columns: 1fr; gap: 12px; }
  .skillMyCard { padding: 12px; }
  .skillMyDialogGrid { grid-template-columns: 1fr; }
  .skillCommunityTitle { font-size: 24px; }
  .skillCommunitySub { font-size: 15px; }
  .skillCommunitySearchRow { margin-bottom: 18px; }
  .skillCreatorRoot .skillCommunitySearch { max-width: none; }
  .skillCommunityGrid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .skillAppBody { gap: 8px; padding: 12px 14px; }
  .skillCreatorRoot .skillAppAvatar {
    flex-basis: 32px;
    width: 32px;
    height: 32px;
    font-size: 12px;
    line-height: 32px;
  }
  .skillAppTitle { font-size: 14px; }
  .skillAppSub { font-size: 11px; }
  .skillCommunityFoot { padding: 20px 0 4px; }
}


</style>
