<template>
  <div class="plan-description" v-html="renderedContent"></div>
</template>

<script>
import MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';

const markdown = new MarkdownIt({ html: true, breaks: true, linkify: true });

export default {
  name: 'PlanDescription',
  props: {
    content: { type: String, default: '' }
  },
  computed: {
    renderedContent() {
      // 保留历史 HTML 描述，统一清理后输出，避免脚本和内联样式破坏卡片。
      return DOMPurify.sanitize(markdown.render(this.content || ''), {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
        FORBID_ATTR: ['style', 'id', 'name'],
        ALLOW_DATA_ATTR: false
      });
    }
  }
};
</script>

<style lang="scss" scoped>
.plan-description {
  min-width: 0;
  max-width: 100%;
  font-size: 14px;
  line-height: 1.75;
  color: var(--text-color);
  overflow-wrap: anywhere;

  :deep(> :first-child) { margin-top: 0; }
  :deep(> :last-child) { margin-bottom: 0; }

  :deep(p) { margin: 0 0 12px; }

  :deep(h1), :deep(h2), :deep(h3), :deep(h4), :deep(h5), :deep(h6) {
    margin: 20px 0 10px;
    font-size: 14px;
    font-weight: 650;
    line-height: 1.5;
    color: var(--text-color);
  }

  :deep(h1), :deep(h2) {
    padding-bottom: 8px;
    border-bottom: 1px solid var(--border-color, rgba(128, 128, 128, 0.18));
    font-size: 16px;
  }

  :deep(ul), :deep(ol) {
    margin: 0 0 14px;
    padding-left: 1.5em;
  }

  :deep(ul) { list-style: disc outside; }
  :deep(ol) { list-style: decimal outside; }
  :deep(ul ul) { list-style-type: circle; }
  :deep(li) { display: list-item; padding-left: 3px; margin: 5px 0; }
  :deep(li::marker) { color: var(--theme-color); font-weight: 600; }
  :deep(li > p) { margin: 0 0 6px; }
  :deep(li > ul), :deep(li > ol) { margin: 6px 0 0; }
  :deep(strong) { font-weight: 650; color: var(--text-color); }

  :deep(blockquote) {
    margin: 14px 0;
    padding: 10px 12px;
    border-left: 3px solid var(--theme-color);
    border-radius: 0 6px 6px 0;
    background: rgba(128, 128, 128, 0.07);
    color: var(--text-muted, var(--text-color));
    font-size: 13px;
  }
  :deep(blockquote > :last-child) { margin-bottom: 0; }

  :deep(a) {
    color: var(--theme-color);
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  :deep(a:focus-visible) { outline: 2px solid var(--theme-color); outline-offset: 3px; }

  :deep(code) {
    padding: 2px 5px;
    border-radius: 4px;
    background: rgba(128, 128, 128, 0.1);
    font-size: 0.88em;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  }
  :deep(pre) {
    max-width: 100%;
    overflow-x: auto;
    margin: 12px 0;
    padding: 12px;
    border-radius: 6px;
    background: rgba(128, 128, 128, 0.07);
    white-space: pre;
  }
  :deep(pre code) { padding: 0; background: none; overflow-wrap: normal; }

  :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    margin: 14px 0;
    border-collapse: collapse;
    font-size: 13px;
  }
  :deep(th), :deep(td) {
    padding: 7px 10px;
    border: 1px solid var(--border-color, rgba(128, 128, 128, 0.18));
    text-align: left;
  }
  :deep(th) { font-weight: 600; background: rgba(128, 128, 128, 0.07); }
  :deep(img), :deep(video) { max-width: 100%; height: auto; border-radius: 6px; }
  :deep(hr) { margin: 16px 0; border: 0; border-top: 1px solid var(--border-color, rgba(128, 128, 128, 0.18)); }
}
</style>
