<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { sanitize, serialize, toWebAddress } from "./rich-text";

const props = defineProps({ modelValue: { type: String, default: "" }, label: { type: String, required: true }, placeholder: { type: String, default: "" } });
const emit = defineEmits(["update:modelValue"]);

const editor = ref(null);
const linkInput = ref(null);
const source = ref(false);
const active = ref({ italic: false, bold: false, link: null });
const link = ref(null);
let emitted = null;
let savedRange = null;

function render() {
  if (editor.value) editor.value.innerHTML = sanitize(props.modelValue);
}
watch(() => props.modelValue, (value) => { if (value !== emitted) { link.value = null; render(); } });
watch(source, (on) => { link.value = null; if (!on) nextTick(render); });

function update() {
  if (!editor.value.textContent) editor.value.innerHTML = "";
  emitted = serialize(editor.value);
  emit("update:modelValue", emitted);
}

function selectionRange() {
  const selection = getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return editor.value?.contains(range.commonAncestorContainer) ? range : null;
}

function anchorAt(range) {
  const node = range?.commonAncestorContainer;
  const from = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  const anchor = from?.closest?.("a");
  return anchor && editor.value.contains(anchor) ? anchor : null;
}

function readSelection() {
  const range = selectionRange();
  if (!range) return;
  active.value = { italic: document.queryCommandState("italic"), bold: document.queryCommandState("bold"), link: anchorAt(range) };
}

function format(command) {
  editor.value.focus();
  document.execCommand("styleWithCSS", false, false);
  document.execCommand(command);
  update();
  readSelection();
}

function openLink() {
  let range = selectionRange();
  if (!range) {
    editor.value.focus();
    getSelection().selectAllChildren(editor.value);
    getSelection().collapseToEnd();
    range = selectionRange();
  }
  const anchor = anchorAt(range);
  if (anchor) {
    range = document.createRange();
    range.selectNodeContents(anchor);
  }
  savedRange = range.cloneRange();
  link.value = { url: anchor?.getAttribute("href") || "", text: "", existing: Boolean(anchor), needsText: range.collapsed, error: "" };
  nextTick(() => linkInput.value?.focus());
}

function restoreRange() {
  editor.value.focus();
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(savedRange);
}

function closeLink() {
  link.value = null;
  restoreRange();
}

function applyLink() {
  const url = toWebAddress(link.value.url);
  if (!url) {
    link.value.error = "주소를 확인하세요. 예: https://hcc.hanyang.ac.kr";
    return;
  }
  const { needsText, text } = link.value;
  closeLink();
  if (needsText) {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.textContent = text.trim() || url;
    document.execCommand("insertHTML", false, anchor.outerHTML);
  } else document.execCommand("createLink", false, url);
  update();
}

function removeLink() {
  closeLink();
  document.execCommand("unlink");
  update();
}

function handleKey(event) {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    document.execCommand("insertLineBreak");
  }
  if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openLink();
  }
}

// Formatting copied from Word or the web is dropped. A pasted address links the selected text.
function paste(event) {
  event.preventDefault();
  const text = event.clipboardData.getData("text/plain").trim();
  const range = selectionRange();
  if (range && !range.collapsed && /^https?:\/\/\S+$/.test(text)) document.execCommand("createLink", false, text);
  else document.execCommand("insertText", false, text.replace(/\s*\n\s*/g, " "));
  update();
}

onMounted(() => {
  render();
  document.addEventListener("selectionchange", readSelection);
});
onBeforeUnmount(() => document.removeEventListener("selectionchange", readSelection));
</script>

<template>
  <div class="rich-text">
    <div class="rich-toolbar" role="toolbar" :aria-label="`${label} 서식`">
      <template v-if="!source">
        <button type="button" title="기울임 (논문 제목에 사용)" :aria-pressed="active.italic" @mousedown.prevent @click="format('italic')"><i aria-hidden="true">가</i>기울임</button>
        <button type="button" title="굵게" :aria-pressed="active.bold" @mousedown.prevent @click="format('bold')"><b aria-hidden="true">가</b>굵게</button>
        <button type="button" title="링크" :aria-pressed="Boolean(active.link)" @mousedown.prevent @click="openLink"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>링크</button>
      </template>
      <button class="source-toggle" type="button" :aria-pressed="source" @click="source = !source">{{ source ? "글쓰기 화면으로" : "HTML" }}</button>
    </div>
    <div v-if="link" class="link-form" role="group" aria-label="링크 입력" @keydown.enter="$event.target.matches('input') && ($event.preventDefault(), applyLink())" @keydown.esc.stop.prevent="closeLink">
      <input v-if="link.needsText" v-model="link.text" type="text" placeholder="표시할 글자" aria-label="표시할 글자" />
      <input ref="linkInput" v-model="link.url" type="text" inputmode="url" placeholder="연결할 주소 붙여넣기" aria-label="연결할 주소" :aria-invalid="Boolean(link.error)" @input="link.error = ''" />
      <button class="button primary" type="button" @click="applyLink">{{ link.existing ? "변경" : "연결" }}</button>
      <button v-if="link.existing" class="button quiet danger" type="button" @click="removeLink">링크 해제</button>
      <button v-else class="button quiet" type="button" @click="closeLink">취소</button>
      <p v-if="link.error" role="alert">{{ link.error }}</p>
    </div>
    <textarea v-if="source" :value="modelValue" class="rich-source" rows="6" spellcheck="false" :aria-label="`${label} HTML`" @input="emit('update:modelValue', $event.target.value)"></textarea>
    <div v-else ref="editor" class="rich-editor" contenteditable="true" role="textbox" aria-multiline="true" data-first-field :aria-label="label" :data-placeholder="placeholder" @input="update" @keydown="handleKey" @paste="paste" @drop.prevent @click="$event.target.closest('a') && $event.preventDefault()"></div>
  </div>
</template>
