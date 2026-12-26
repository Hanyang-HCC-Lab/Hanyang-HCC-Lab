<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRaw, watch } from "vue";
import { publishingConfig, publishingConfigured } from "./publish-config";
import { copy, diff, finalize, isContent, listOf, merge, nextIndex, revert } from "./draft";
import { icons } from "./icons";
import RichText from "./RichText.vue";
import { paperSentence } from "./rich-text";

const STORAGE_KEY = "hcc-lab-admin-draft-v3";
const CACHE_KEY = "hcc-lab-admin-cache";
const LEGACY_KEY = "hcc-lab-admin-draft-v2";
const tags = ["hai", "vr", "dm", "fashion", "social", "health", "cv", "nlp", "safety"];
const tagLabels = {
  hai: "Human-AI Interaction", vr: "VR/AR/XR", dm: "Data Mining", fashion: "Fashion",
  social: "Social Computing", health: "Digital Health", cv: "Computer Vision",
  nlp: "Natural Language Processing", safety: "AI Safety",
};
const memberGroups = [
  "Professor",
  "Ph.D. Candidates",
  "Ph.D. Students",
  "Research Associates",
  "M.S. Students",
  "Undergraduate Students",
  "Administrative Staff",
];
const awardOptions = [
  ["", "수상 없음"],
  ["best_paper", "Best Paper Award"],
  ["grand_paper", "Grand Paper Award"],
  ["outstanding_paper", "Outstanding Paper Award"],
  ["honorable_mention", "Honorable Mention Award"],
  ["best_presentation", "Best Presentation Award"],
  ["new_challenge", "New Challenge Award"],
];
const kImpactLabel = "컴퓨터공학분야 우수국제학술대회";
const publicationLinkFields = [
  ["paper", "논문 PDF·공식 링크"], ["ACM", "ACM 링크"], ["DOI", "DOI 링크"],
  ["ACL", "ACL Anthology 링크"], ["IEEE", "IEEE 링크"], ["ECVA", "ECVA 링크"],
  ["presentation", "발표 영상"], ["slide", "슬라이드 PDF"], ["poster", "포스터 PDF"],
  ["demo", "데모 링크"], ["media", "언론·미디어 링크"],
];
const primaryLinks = ["paper", "DOI", "slide", "poster", "presentation"];
const emptyState = () => ({ news: [], international: [], domestic: [], members: { people: [], alumni: [] }, gallery: [] });
function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}
// v3 keeps the repository version an edit started from, so later repository
// updates can be merged in. A draft exists only while there are real edits.
const storedDraft = readStorage(STORAGE_KEY);
const hasStoredDraft = isContent(storedDraft?.base) && isContent(storedDraft?.state);
// Older browser drafts predate the members/gallery editor. Keep the user's
// existing news/publication edits, but seed any newly introduced section from
// the repository so its editor never opens empty.
function stateFromDraft(draft, baseline) {
  const next = copy(baseline);
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return next;

  ["news", "international", "domestic", "gallery"].forEach((key) => {
    if (Array.isArray(draft[key])) next[key] = draft[key];
  });
  // v2 stored only the active-member array. Preserve it while retaining the
  // alumni collection required by the public Members component.
  if (Array.isArray(draft.members)) next.members.people = draft.members;
  if (draft.members && typeof draft.members === "object" && !Array.isArray(draft.members)) {
    if (Array.isArray(draft.members.people)) next.members.people = draft.members.people;
    if (Array.isArray(draft.members.alumni)) next.members.alumni = draft.members.alumni;
  }
  return next;
}

// The last repository content seen here shows at once while the latest loads.
const lastSeen = hasStoredDraft ? null : readStorage(CACHE_KEY);
const baselineState = ref(hasStoredDraft ? storedDraft.base : isContent(lastSeen) ? lastSeen : emptyState());
const state = ref(hasStoredDraft ? storedDraft.state : copy(baselineState.value));
// On a first visit there is nothing to show until the repository answers.
const loading = ref(!hasStoredDraft && !isContent(lastSeen));
const loadFailed = ref(false);
const legacyDraft = ref(null);
const changes = ref([]);
const conflicts = ref([]);

const navGroups = [
  ["", [["overview", "개요"]]],
  ["콘텐츠", [["news", "소식"], ["international", "국제 논문"], ["domestic", "국내 논문"], ["members", "멤버"], ["alumni", "Alumni"], ["gallery", "갤러리"]]],
  ["", [["deployment", "검토 및 게시"]]],
];
const sections = Object.fromEntries(navGroups.flatMap(([, items]) => items));
const contentSections = navGroups[1][1];
const itemNouns = { news: "소식", international: "논문", domestic: "논문", members: "멤버", alumni: "Alumni", gallery: "이벤트" };
const kindLabels = { added: "추가", changed: "수정", deleted: "삭제" };
const fieldLabels = {
  date: "날짜", content: "내용", year: "연도", title: "제목", author: "저자", venue: "학회·저널", link: "링크", tags: "태그",
  acceptance_rate: "수락률", oral_acceptance_rate: "Oral 수락률", additional: "기타 통계", award: "수상", kImpact: "등재 정보",
  group: "구분", name: "이름", nameKo: "한글 이름", image: "사진", images: "사진", email: "이메일", note: "표시 문구",
  description: "설명", caption: "설명",
};
const sectionFromHash = () => (sections[location.hash.slice(1)] ? location.hash.slice(1) : "overview");

const section = ref(sectionFromHash());
const selectedIndex = ref(0);
const query = ref("");
const searchInput = ref(null);
const listPanel = ref(null);
const editorMode = ref("edit");
const previewViewport = ref("desktop");
const detailOpen = ref(false);
const toast = ref(null);
const loginEmail = ref("");
const loginPassword = ref("");
const loginMessage = ref("");
const signingIn = ref(false);
const isAuthenticated = ref(false);
const published = ref(null);
const publishing = ref(false);
const uploading = ref("");
const galleryPreviewIndex = ref(0);

const isPublication = computed(() => ["international", "domestic"].includes(section.value));
const isContentSection = computed(() => Boolean(itemNouns[section.value]));
const currentItems = computed(() => (isContentSection.value ? listOf(state.value, section.value) : []));
const selected = computed(() => currentItems.value[selectedIndex.value]);
const dirty = computed(() => changes.value.length > 0);
const matchingItemCount = computed(() => currentItems.value.filter(matchesQuery).length);
const changeKinds = computed(() => new Map(changes.value.map((change) => [`${change.section}:${change.index}`, change.kind])));
const changeCount = (key) => changes.value.filter((change) => change.section === key).length;
// Reads `changes` itself, not `dirty`: it must run again after every save, and
// must not run on every keystroke.
const validationErrors = computed(() => (changes.value.length ? validate(toRaw(state.value)) : []));
const isConflict = (change) => conflicts.value.some((entry) => entry.section === change.section && (entry.index === null || entry.index === change.index));
const saveState = computed(() => (loading.value ? "최신 내용을 불러오는 중…" : dirty.value ? `변경 ${changes.value.length}건 · 이 브라우저에 자동 저장됨` : "홈페이지와 동일"));
const recentPapers = computed(() => ["international", "domestic"].map((key) => ({ label: sections[key], items: state.value[key].slice(0, 20) })));
function writeFromPaper(event) {
  const [key, index] = event.target.value.split(":");
  const paper = state.value[["international", "domestic"][key]]?.[index];
  if (paper) selected.value.content = paperSentence(paper);
}
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

let saveTimer;
function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  changes.value = diff(toRaw(baselineState.value), toRaw(state.value));
  if (!changes.value.length) {
    conflicts.value = [];
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ base: baselineState.value, state: state.value }));
  } catch {
    notify("이 브라우저에 초안을 저장하지 못했습니다. 게시하거나 JSON을 내려받아 보관하세요.", { tone: "error" });
  }
}
// Comparing and storing everything is the slowest part of typing, so wait for a pause.
watch([state, baselineState], () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDraft, 150);
}, { deep: true });
const savePending = () => { if (saveTimer) saveDraft(); };
saveDraft();

let toastTimer;
function notify(message, { tone = "info", action, run, sticky = false } = {}) {
  clearTimeout(toastTimer);
  toast.value = { message, tone, action, run };
  if (!sticky) toastTimer = setTimeout(() => { toast.value = null; }, action || tone === "error" ? 9000 : 4500);
}
function runToastAction() {
  const { run } = toast.value;
  toast.value = null;
  run();
}

function ensurePublication(item) {
  if (!item.link) item.link = {};
  if (!item.acceptance_rate) item.acceptance_rate = {};
  if (!item.oral_acceptance_rate) item.oral_acceptance_rate = {};
  if (!item.award) item.award = {};
  if (!item.additional) item.additional = {};
  if (!Array.isArray(item.kImpact)) item.kImpact = [];
}

function chooseSection(next) {
  section.value = next;
  if (location.hash.slice(1) !== next) location.hash = next;
}

function openSection(next) {
  selectedIndex.value = 0;
  query.value = "";
  editorMode.value = "edit";
  detailOpen.value = false;
  if (isPublication.value && selected.value) ensurePublication(selected.value);
  window.scrollTo(0, 0);
}
watch(section, openSection, { flush: "sync" });
const handleHash = () => { section.value = sectionFromHash(); };

function openChange(change) {
  chooseSection(change.section);
  if (change.kind === "deleted") return;
  const index = currentItems.value.findIndex((item) => item.index === change.index);
  if (index === -1) return;
  selectItem(index);
  revealSelected();
}

function openError(error) {
  chooseSection(error.section);
  selectItem(error.position);
  revealSelected();
}

function revealSelected() {
  nextTick(() => listPanel.value?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" }));
}

function undoChange(change) {
  revert(baselineState.value, state.value, change);
  selectedIndex.value = 0;
  notify(`${kindLabels[change.kind]} 1건을 되돌렸습니다.`);
}

function matchesQuery(item) {
  const needle = query.value.trim().toLocaleLowerCase();
  if (!needle) return true;
  if (!item) return false;
  return JSON.stringify(item).toLocaleLowerCase().includes(needle);
}

watch(query, () => {
  if (!query.value) revealSelected();
  const firstMatch = currentItems.value.findIndex(matchesQuery);
  if (firstMatch !== -1 && !matchesQuery(selected.value)) selectedIndex.value = firstMatch;
});

watch(() => [section.value, selectedIndex.value], () => {
  galleryPreviewIndex.value = 0;
});

function selectItem(index) {
  if (isPublication.value) ensurePublication(currentItems.value[index]);
  selectedIndex.value = index;
  detailOpen.value = true;
}

function labelFor(item, key = section.value) {
  const label = key === "news" ? item.content?.replace(/<[^>]*>/g, "")
    : ["members", "alumni"].includes(key) ? item.name?.replace(/&nbsp;/g, "")
      : key === "gallery" ? item.caption : item.title;
  return text(label) || "제목 없음";
}

function metaFor(item) {
  if (section.value === "news") return item.date;
  if (section.value === "members") return [item.nameKo, item.group].filter(Boolean).join(" · ");
  if (section.value === "alumni") return item.description;
  if (section.value === "gallery") return `사진 ${galleryImages(item).length}장`;
  return [item.year, item.venue].filter(Boolean).join(" · ");
}

function addItem() {
  const now = new Date();
  const month = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][now.getMonth()]}. ${now.getFullYear()}`;
  const list = currentItems.value;
  const index = nextIndex(list);
  const item = {
    news: { index, date: month, content: "" },
    members: { index, group: "M.S. Students", name: "", nameKo: "", image: "", email: "", link: "" },
    alumni: { index, name: "", description: "" },
    gallery: { index, image: "", caption: `[${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}] ` },
  }[section.value] || { index, year: now.getFullYear(), title: "", author: "", venue: "", date: "", kImpact: [], tags: ["hai"], link: {}, acceptance_rate: {}, award: {}, oral_acceptance_rate: {}, additional: {} };
  query.value = "";
  if (section.value === "members") list.push(item);
  else list.unshift(item);
  editorMode.value = "edit";
  selectItem(list.length && section.value === "members" ? list.length - 1 : 0);
  revealSelected();
  nextTick(() => document.querySelector("[data-first-field]")?.focus({ preventScroll: true }));
}

function deleteItem() {
  const list = currentItems.value;
  const at = selectedIndex.value;
  const [removed] = list.splice(at, 1);
  const from = section.value;
  selectedIndex.value = Math.min(at, Math.max(0, list.length - 1));
  detailOpen.value = false;
  notify(`“${labelFor(removed).slice(0, 40)}” 항목을 삭제했습니다.`, {
    action: "실행 취소",
    run: () => {
      listOf(state.value, from).splice(at, 0, removed);
      if (section.value === from) selectItem(at);
    },
  });
}

// Separate from deleting: only this button adds someone to the public alumni list.
function moveToAlumni() {
  const { people, alumni } = state.value.members;
  const at = selectedIndex.value;
  const [person] = people.splice(at, 1);
  const index = nextIndex(alumni);
  alumni.unshift({ index, name: person.name, ...(text(person.nameKo) && { nameKo: person.nameKo }), description: "", ...(text(person.link) && { link: person.link }) });
  chooseSection("alumni");
  selectItem(0);
  nextTick(() => document.querySelector("[data-alumni-description]")?.focus({ preventScroll: true }));
  notify(`${text(person.name) || "멤버"}님을 Alumni로 옮겼습니다. 학위와 현재 소속을 적어 주세요.`, {
    action: "실행 취소",
    run: () => {
      const list = state.value.members.alumni;
      const moved = list.findIndex((item) => item.index === index);
      if (moved !== -1) list.splice(moved, 1);
      state.value.members.people.splice(at, 0, person);
      chooseSection("members");
      selectItem(at);
      revealSelected();
    },
  });
}

function toggleTag(tag) {
  const paperTags = selected.value.tags || (selected.value.tags = []);
  const index = paperTags.indexOf(tag);
  index === -1 ? paperTags.push(tag) : paperTags.splice(index, 1);
}

function awardType(award) {
  return awardOptions.find(([key]) => key && Object.prototype.hasOwnProperty.call(award || {}, key))?.[0] || "";
}

function setAwardType(type) {
  selected.value.award = type ? { [type]: "" } : {};
}

function hasKImpact(item) {
  return Array.isArray(item.kImpact) && item.kImpact.includes(kImpactLabel);
}

function toggleKImpact(enabled) {
  const labels = Array.isArray(selected.value.kImpact) ? selected.value.kImpact : [];
  const index = labels.indexOf(kImpactLabel);
  if (enabled && index === -1) labels.push(kImpactLabel);
  if (!enabled && index !== -1) labels.splice(index, 1);
  selected.value.kImpact = labels;
}

function kImpactText(item) {
  return Array.isArray(item.kImpact) ? item.kImpact.join("\n") : "";
}

function setKImpactText(value) {
  selected.value.kImpact = value.split("\n").map((label) => label.trim()).filter(Boolean);
}

function text(value) {
  return String(value || "").trim();
}

function galleryImages(item) {
  const images = Array.isArray(item?.images) ? item.images : [];
  return images.length ? images : text(item?.image) ? [item.image] : [];
}

function replaceGalleryImages(images, item = selected.value) {
  if (!item) return;
  item.image = images[0] || "";
  if (images.length > 1 || (images.length === 1 && !text(images[0]))) item.images = images;
  else delete item.images;
  galleryPreviewIndex.value = Math.min(galleryPreviewIndex.value, Math.max(0, images.length - 1));
}

function addGalleryImageField() {
  replaceGalleryImages([...galleryImages(selected.value), ""]);
}

function updateGalleryImage(index, value) {
  const images = [...galleryImages(selected.value)];
  images[index] = value;
  replaceGalleryImages(images);
}

function moveGalleryImage(index, direction) {
  const images = [...galleryImages(selected.value)];
  const nextIndex = index + direction;
  if (nextIndex < 0 || nextIndex >= images.length) return;
  [images[index], images[nextIndex]] = [images[nextIndex], images[index]];
  replaceGalleryImages(images);
  galleryPreviewIndex.value = nextIndex;
}

function removeGalleryImage(index) {
  const images = [...galleryImages(selected.value)];
  images.splice(index, 1);
  replaceGalleryImages(images);
}

function galleryPreviewImage() {
  const images = galleryImages(selected.value);
  if (!images.length) return "";
  return images[Math.min(galleryPreviewIndex.value, images.length - 1)];
}

function stepGalleryPreview(direction) {
  const images = galleryImages(selected.value);
  if (images.length < 2) return;
  galleryPreviewIndex.value = (galleryPreviewIndex.value + direction + images.length) % images.length;
}

function isWebAddress(value) {
  if (!text(value)) return true;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function validate(content) {
  const errors = [];
  contentSections.forEach(([key, title]) => {
    const list = listOf(content, key);
    const numbers = new Set();
    list.forEach((item, position) => {
      const add = (message) => errors.push({ section: key, position, title, label: labelFor(item, key), message });
      const links = [item.image, ...(item.images || []), ...(typeof item.link === "object" ? Object.values(item.link || {}) : [item.link])];
      if (!Number.isFinite(item.index)) add("번호를 입력하세요.");
      else if (numbers.has(item.index)) add(`번호 ${item.index}이(가) 중복됩니다.`);
      numbers.add(item.index);
      if (links.some((link) => !isWebAddress(link))) add("링크 주소를 확인하세요. https://로 시작해야 합니다.");
      if (key === "news") {
        if (!text(item.date)) add("날짜를 입력하세요.");
        if (!text(item.content)) add("내용을 입력하세요.");
      } else if (key === "members") {
        if (!text(item.group) || !text(item.name) || !text(item.nameKo)) add("구분, 영문 이름, 한글 이름을 입력하세요.");
      } else if (key === "alumni") {
        if (!text(item.name)) add("이름을 입력하세요.");
        if (!text(item.description)) add("학위와 현재 소속을 입력하세요.");
      } else if (key === "gallery") {
        const images = galleryImages(item);
        if (!text(item.caption)) add("설명을 입력하세요.");
        if (!images.length || images.some((image) => !text(image))) add("사진을 추가하거나 빈 주소 칸을 지우세요.");
      } else {
        if (!Number.isInteger(item.year) || item.year < 1900 || item.year > 2100) add("연도를 확인하세요.");
        if (!text(item.title)) add("제목을 입력하세요.");
        if (!text(item.author)) add("저자를 입력하세요.");
        if ((item.tags || []).some((tag) => !tags.includes(tag))) add("지원하지 않는 태그가 있습니다.");
      }
    });
  });
  return errors;
}
const selectedErrors = computed(() => validationErrors.value.filter((error) => error.section === section.value && error.position === selectedIndex.value));

function downloadJson(payload, filename) {
  const file = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadAllDrafts() {
  downloadJson(finalize(toRaw(baselineState.value), toRaw(state.value)), "hcc-lab-content-draft.json");
}

function resetDraft() {
  const previous = copy(state.value);
  const count = changes.value.length;
  state.value = copy(baselineState.value);
  selectedIndex.value = 0;
  notify(`변경 ${count}건을 모두 되돌렸습니다.`, { action: "실행 취소", run: () => { state.value = previous; } });
}

function openLegacyDraft() {
  state.value = legacyDraft.value;
  dismissLegacyDraft();
  chooseSection("deployment");
}

function dismissLegacyDraft() {
  legacyDraft.value = null;
  localStorage.removeItem(LEGACY_KEY);
}

function setEditorMode(mode) {
  editorMode.value = mode;
}

function handleKeyboardShortcut(event) {
  const target = event.target;
  const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLocaleLowerCase() === "p") {
    event.preventDefault();
    editorMode.value = editorMode.value === "edit" ? "preview" : "edit";
    return;
  }
  if (event.key === "/" && !isTyping && isContentSection.value) {
    event.preventDefault();
    nextTick(() => searchInput.value?.focus());
  }
  if (event.key === "Escape" && query.value) {
    query.value = "";
    searchInput.value?.blur();
  }
}

const cognito = () => import("./cognito");

async function restoreSession() {
  // Skip the download when nobody has signed in on this browser.
  if (!publishingConfigured || !localStorage.getItem(`CognitoIdentityServiceProvider.${publishingConfig.clientId}.LastAuthUser`)) return;
  isAuthenticated.value = await getIdToken().then(Boolean, () => false);
}

async function signOut() {
  (await cognito()).signOut();
  isAuthenticated.value = false;
}

async function signIn() {
  loginMessage.value = "";
  signingIn.value = true;
  try {
    await (await cognito()).signIn(loginEmail.value.trim(), loginPassword.value);
    isAuthenticated.value = true;
    loginPassword.value = "";
  } catch (error) {
    loginMessage.value = error instanceof Error ? error.message : "로그인 설정을 확인하세요.";
  } finally {
    signingIn.value = false;
  }
}

const getIdToken = async () => (await cognito()).getIdToken();

async function uploadFile(file, kind, year) {
  const token = await getIdToken();
  const response = await fetch(`${publishingConfig.apiUrl.replace(/\/$/, "")}/upload-url`, {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json" },
    body: JSON.stringify({ kind, filename: file.name, year }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "업로드 주소를 만들지 못했습니다.");

  const uploadResponse = await fetch(result.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": result.contentType },
    body: file,
  });
  if (!uploadResponse.ok) throw new Error("S3에 파일을 올리지 못했습니다.");
  return result.publicUrl;
}

function uploadReady() {
  if (!publishingConfigured) {
    notify("업로드 서비스 설정이 아직 완료되지 않았습니다.", { tone: "error" });
    return false;
  }
  if (!isAuthenticated.value) {
    notify("파일을 올리려면 로그인이 필요합니다. 작성한 내용은 그대로 유지됩니다.", { action: "로그인", run: () => chooseSection("deployment") });
    return false;
  }
  return true;
}

async function uploadAsset(event, kind, targetKey) {
  const file = event.target.files?.[0];
  // Let a person select the exact same file again after fixing an error.
  event.target.value = "";
  if (!file || !uploadReady()) return;
  const item = selected.value;
  uploading.value = `${kind}:${targetKey}`;
  notify(`“${file.name}” 올리는 중…`, { sticky: true });
  try {
    const publicUrl = await uploadFile(file, kind, item.year);
    if (["image", "link"].includes(targetKey)) item[targetKey] = publicUrl;
    else item.link[targetKey] = publicUrl;
    notify(`“${file.name}” 파일을 올리고 주소를 입력했습니다. 게시하면 홈페이지에 반영됩니다.`);
  } catch (error) {
    notify(error instanceof Error ? error.message : "파일을 올리지 못했습니다.", { tone: "error" });
  } finally {
    uploading.value = "";
  }
}

async function uploadGalleryImages(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = "";
  if (!files.length || !uploadReady()) return;
  const item = selected.value;
  uploading.value = "gallery:images";
  let done = 0;
  try {
    for (const file of files) {
      notify(`사진 ${files.length}장 중 ${done + 1}장 올리는 중…`, { sticky: true });
      const publicUrl = await uploadFile(file, "gallery");
      replaceGalleryImages([...galleryImages(item).filter((image) => text(image)), publicUrl], item);
      done += 1;
    }
    notify(`사진 ${done}장을 추가했습니다.`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "파일을 올리지 못했습니다.";
    notify(`${reason} 완료된 ${done}장은 추가했습니다.`, { tone: "error" });
  } finally {
    uploading.value = "";
  }
}

function uploadingAsset(kind, targetKey) {
  return uploading.value === `${kind}:${targetKey}`;
}

async function fetchRepository({ exact = false } = {}) {
  const repository = "Hanyang-HCC-Lab/Hanyang-HCC-Lab";
  // Raw files on a branch are cached for minutes; a commit address is always exact.
  let revision = "main";
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/commits/main`, { headers: { Accept: "application/vnd.github.sha" }, cache: "no-store" });
    if (response.ok) revision = (await response.text()).trim();
  } catch { /* handled below */ }
  if (exact && revision === "main") throw new Error("최신 홈페이지 데이터를 확인하지 못해 게시하지 않았습니다. 잠시 후 다시 시도하세요.");
  const [news, international, domestic, members, gallery] = await Promise.all([
    "news.json", "publications.json", "publications_domestic.json", "members.json", "gallery.json",
  ].map(async (file) => {
    const response = await fetch(`https://raw.githubusercontent.com/${repository}/${revision}/frontend/src/${file}`);
    if (!response.ok) throw new Error(`최신 ${file}을 불러오지 못했습니다.`);
    return response.json();
  }));
  return { news, international, domestic, members, gallery };
}

// Bring in the latest repository content. Returns true when it changed anything.
function applyRepository(latest) {
  const base = toRaw(baselineState.value);
  if (!diff(base, latest).length) return false;
  const current = selected.value?.index;
  const result = merge(base, toRaw(state.value), latest);
  baselineState.value = copy(latest);
  state.value = result.state;
  conflicts.value = result.conflicts;
  const at = currentItems.value.findIndex((item) => item.index === current);
  selectedIndex.value = Math.max(0, at);
  if (isPublication.value && selected.value) ensurePublication(selected.value);
  return true;
}

async function publishDraft() {
  savePending();
  publishing.value = true;
  loginMessage.value = "";
  published.value = null;
  try {
    if (applyRepository(await fetchRepository({ exact: true }))) {
      loginMessage.value = "그 사이 홈페이지 데이터가 바뀌어 최신 내용과 합쳤습니다. 변경 목록을 확인한 뒤 다시 게시하세요.";
      return;
    }
    const token = await getIdToken();
    const payload = finalize(toRaw(baselineState.value), toRaw(state.value));
    const response = await fetch(`${publishingConfig.apiUrl.replace(/\/$/, "")}/publish`, {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "게시 요청에 실패했습니다.");
    // Anything typed while the request was running stays as a new change.
    const { state: next } = merge(payload, toRaw(state.value), payload);
    baselineState.value = copy(payload);
    state.value = next;
    published.value = { url: result.commitUrl };
  } catch (error) {
    loginMessage.value = error instanceof Error ? error.message : "게시 중 오류가 발생했습니다.";
  } finally {
    publishing.value = false;
  }
}

async function loadRepositoryData() {
  try {
    const latest = await fetchRepository();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(latest));
    } catch { /* only makes the next visit slower */ }
    if (applyRepository(latest) && hasStoredDraft) notify("홈페이지의 최신 내용을 불러와 작성 중인 초안과 합쳤습니다.");
  } catch {
    try {
      if (loading.value) applyRepository((await import("./bundled-content")).default);
      notify("최신 홈페이지 데이터를 확인하지 못했습니다. 게시할 때 다시 확인합니다.", { tone: "error" });
    } catch {
      loadFailed.value = true;
      return;
    }
  }
  loading.value = false;
  // Earlier versions saved a full copy on every visit, edited or not.
  const legacy = readStorage(LEGACY_KEY);
  if (!legacy) return;
  const restored = stateFromDraft(legacy, toRaw(baselineState.value));
  if (diff(toRaw(baselineState.value), restored).length) legacyDraft.value = restored;
  else localStorage.removeItem(LEGACY_KEY);
}

onMounted(() => {
  restoreSession();
  loadRepositoryData();
  window.addEventListener("keydown", handleKeyboardShortcut);
  window.addEventListener("hashchange", handleHash);
  window.addEventListener("pagehide", savePending);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleKeyboardShortcut);
  window.removeEventListener("hashchange", handleHash);
  window.removeEventListener("pagehide", savePending);
});
</script>

<template>
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="#overview"><span class="brand-mark" aria-hidden="true">H</span><span>HCC Lab<small>홈페이지 관리자</small></span></a>
      <nav aria-label="관리 메뉴">
        <div v-for="([group, items], at) in navGroups" :key="at" class="nav-group">
          <p v-if="group">{{ group }}</p>
          <a v-for="[key, label] in items" :key="key" class="nav-item" :href="`#${key}`" :aria-current="section === key ? 'page' : undefined">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons[key]"></svg>
            <span>{{ label }}</span>
            <b v-if="key === 'deployment' ? changes.length : changeCount(key)" class="nav-changes" :aria-label="`변경 ${key === 'deployment' ? changes.length : changeCount(key)}건`">{{ key === "deployment" ? changes.length : changeCount(key) }}</b>
          </a>
        </div>
      </nav>
      <a class="site-link" href="https://hcc.hanyang.ac.kr" target="_blank" rel="noopener">홈페이지 열기 <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.external"></svg></a>
    </aside>

    <main class="workspace">
      <header class="topbar">
        <h1>{{ sections[section] }}</h1>
        <p class="save-state" :class="{ dirty }" role="status"><i aria-hidden="true"></i>{{ saveState }}</p>
        <a v-if="section !== 'deployment'" class="button" :class="dirty ? 'primary' : 'quiet'" href="#deployment">{{ dirty ? `${changes.length}건 검토 및 게시` : "검토 및 게시" }}</a>
      </header>

      <div v-if="legacyDraft" class="banner" role="region" aria-label="이전 초안 안내">
        <div><strong>이 브라우저에 예전 초안이 있습니다.</strong><p>지금은 최신 홈페이지 내용을 보여주고 있습니다. 예전 초안에는 오래된 내용이 섞여 있을 수 있으니, 직접 작성하던 내용이 있을 때만 여세요.</p></div>
        <div class="banner-actions"><button class="button" type="button" @click="openLegacyDraft">초안 열어보기</button><button class="button quiet" type="button" @click="dismissLegacyDraft">초안 버리기</button></div>
      </div>

      <div v-if="loading" class="page">
        <p v-if="loadFailed" class="empty" role="alert">홈페이지 내용을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침하세요.</p>
      </div>

      <div v-else-if="section === 'overview'" class="page">
        <section class="overview-status">
          <h2>{{ dirty ? `게시하지 않은 변경이 ${changes.length}건 있습니다.` : "모든 내용이 홈페이지와 같습니다." }}</h2>
          <p>{{ dirty ? "변경 내용을 검토하고 게시하면 홈페이지에 반영됩니다." : "수정할 항목을 고르세요. 게시하기 전에는 홈페이지가 바뀌지 않습니다." }}</p>
          <a v-if="dirty" class="button primary" href="#deployment">변경 내용 검토</a>
        </section>
        <ul class="overview-list">
          <li v-for="[key, label] in contentSections" :key="key">
            <a :href="`#${key}`">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons[key]"></svg>
              <strong>{{ label }}</strong>
              <span class="latest">{{ listOf(state, key).length ? labelFor(listOf(state, key)[0], key) : "" }}</span>
              <span v-if="changeCount(key)" class="badge changed">변경 {{ changeCount(key) }}</span>
              <span class="count">{{ listOf(state, key).length }}</span>
            </a>
          </li>
        </ul>
      </div>

      <div v-else-if="section === 'deployment'" class="page review">
        <section v-if="published && !dirty" class="result">
          <span class="result-icon"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.check"></svg></span>
          <div><h2>게시 요청을 보냈습니다.</h2><p>보통 몇 분 안에 홈페이지에 반영됩니다.</p>
          <p class="links"><a href="https://hcc.hanyang.ac.kr" target="_blank" rel="noopener">홈페이지 확인</a><a href="https://github.com/Hanyang-HCC-Lab/Hanyang-HCC-Lab/actions/workflows/deploy-website.yml" target="_blank" rel="noopener">배포 진행 상황</a><a v-if="published.url" :href="published.url" target="_blank" rel="noopener">변경 기록</a></p></div>
        </section>

        <section>
          <div class="section-head"><h2>변경 내용 <span v-if="dirty" class="count">{{ changes.length }}</span></h2>
            <div v-if="dirty" class="row-actions"><button class="button quiet" type="button" @click="downloadAllDrafts">JSON 내려받기</button><button class="button quiet danger" type="button" @click="resetDraft">모두 되돌리기</button></div>
          </div>
          <p v-if="!dirty" class="empty">게시할 변경이 없습니다. 콘텐츠를 수정하면 여기에 모입니다.</p>
          <ul v-else class="change-list">
            <li v-for="change in changes" :key="`${change.section}-${change.kind}-${change.index}`">
              <span class="badge" :class="change.kind">{{ kindLabels[change.kind] }}</span>
              <button class="change-main" type="button" :disabled="change.kind === 'deleted'" @click="openChange(change)">
                <strong>{{ labelFor(change.item, change.section) }}</strong>
                <small>{{ sections[change.section] }} {{ change.index }}번<template v-if="change.fields.length"> · {{ [...new Set(change.fields.map((field) => fieldLabels[field] || field))].join(", ") }}</template></small>
                <small v-if="isConflict(change)" class="conflict">홈페이지에서도 바뀐 항목입니다. 게시하면 이 초안의 내용이 남습니다.</small>
              </button>
              <button class="button quiet" type="button" :aria-label="`${labelFor(change.item, change.section)} 되돌리기`" @click="undoChange(change)">되돌리기</button>
            </li>
          </ul>
        </section>

        <section v-if="validationErrors.length">
          <div class="section-head"><h2>고쳐야 할 항목 <span class="count error">{{ validationErrors.length }}</span></h2></div>
          <ul class="change-list errors">
            <li v-for="(error, at) in validationErrors" :key="at"><button class="change-main" type="button" @click="openError(error)"><strong>{{ error.message }}</strong><small>{{ error.title }} · {{ error.label }}</small></button><span class="go" aria-hidden="true">수정하기</span></li>
          </ul>
        </section>

        <section class="publish-box">
          <template v-if="!publishingConfigured"><h2>게시 연결이 설정되지 않았습니다.</h2><p>이 환경에서는 편집과 JSON 내려받기만 할 수 있습니다.</p></template>
          <template v-else-if="isAuthenticated">
            <div><h2>홈페이지에 게시</h2><p>{{ validationErrors.length ? "위 항목을 고치면 게시할 수 있습니다." : dirty ? "위 변경 내용이 공개 홈페이지에 반영됩니다." : "변경이 생기면 게시할 수 있습니다." }}</p></div>
            <div class="row-actions"><button class="button quiet" type="button" @click="signOut">로그아웃</button><button class="button primary" type="button" :disabled="publishing || !dirty || validationErrors.length > 0" @click="publishDraft">{{ publishing ? "게시하는 중…" : dirty ? `${changes.length}건 게시` : "게시" }}</button></div>
          </template>
          <form v-else class="login-form" @submit.prevent="signIn">
            <div><h2>관리자 로그인</h2><p>파일 업로드와 게시에 필요합니다.</p></div>
            <label class="field"><span>이메일</span><input v-model="loginEmail" type="email" autocomplete="username" required /></label>
            <label class="field"><span>비밀번호</span><input v-model="loginPassword" type="password" autocomplete="current-password" required /></label>
            <button class="button primary" type="submit" :disabled="signingIn">{{ signingIn ? "로그인하는 중…" : "로그인" }}</button>
          </form>
          <p v-if="loginMessage" class="publish-message" role="alert">{{ loginMessage }}</p>
        </section>
      </div>

      <div v-else class="editor" :class="{ 'detail-open': detailOpen }">
        <section ref="listPanel" class="list-panel" :aria-label="`${sections[section]} 목록`">
          <div class="list-toolbar">
            <label class="search"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.search"></svg><input ref="searchInput" v-model="query" type="search" placeholder="검색" :aria-label="`${sections[section]} 검색`" /><kbd v-if="!query" aria-hidden="true">/</kbd></label>
            <button class="button primary add" type="button" @click="addItem"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.plus"></svg>추가</button>
          </div>
          <p class="list-count" role="status">{{ query ? `${currentItems.length}건 중 ${matchingItemCount}건` : `전체 ${currentItems.length}건` }}</p>
          <button v-for="(item, index) in currentItems" v-show="matchesQuery(item)" :key="index" class="content-row" type="button" :aria-current="selectedIndex === index ? 'true' : undefined" @click="selectItem(index)">
            <span class="item-index">{{ item.index }}</span>
            <span class="item-text"><strong>{{ labelFor(item) }}</strong><small>{{ metaFor(item) }}</small></span>
            <span v-if="changeKinds.get(`${section}:${item.index}`)" class="badge" :class="changeKinds.get(`${section}:${item.index}`)">{{ kindLabels[changeKinds.get(`${section}:${item.index}`)] }}</span>
          </button>
          <p v-if="query && !matchingItemCount" class="empty">“{{ query }}” 검색 결과가 없습니다.<button class="button quiet" type="button" @click="query = ''">검색 지우기</button></p>
        </section>

        <section v-if="selected" class="inspector" :aria-label="`${itemNouns[section]} 편집`">
          <div class="inspector-toolbar">
            <button class="button quiet icon-only back" type="button" aria-label="목록으로" @click="detailOpen = false"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.back"></svg></button>
            <div class="segmented" role="group" aria-label="보기 방식" :title="isMac ? '⌘⇧P로 전환' : 'Ctrl+Shift+P로 전환'">
              <button type="button" :aria-pressed="editorMode === 'edit'" @click="setEditorMode('edit')">편집</button>
              <button type="button" :aria-pressed="editorMode === 'preview'" @click="setEditorMode('preview')">미리보기</button>
            </div>
            <div v-if="editorMode === 'preview'" class="segmented" role="group" aria-label="미리보기 너비">
              <button type="button" :aria-pressed="previewViewport === 'desktop'" @click="previewViewport = 'desktop'">데스크톱</button>
              <button type="button" :aria-pressed="previewViewport === 'mobile'" @click="previewViewport = 'mobile'">모바일</button>
            </div>
            <div class="item-actions">
              <button v-if="section === 'members'" class="button" type="button" @click="moveToAlumni"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.alumni"></svg>Alumni로 이동</button>
              <button class="button quiet danger delete" type="button" @click="deleteItem"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.trash"></svg>{{ itemNouns[section] }} 삭제</button>
            </div>
          </div>

          <form v-if="editorMode === 'edit'" class="edit-panel" @submit.prevent>
            <ul v-if="selectedErrors.length && changeKinds.get(`${section}:${selected.index}`) !== 'added'" class="field-errors"><li v-for="error in selectedErrors" :key="error.message">{{ error.message }}</li></ul>

            <div v-if="section === 'news'" class="fields">
              <div class="field full"><span>내용</span>
                <RichText :key="`${selectedIndex}-${currentItems.length}`" v-model="selected.content" label="소식 내용" placeholder="예: Our paper has been accepted to CHI 2027." />
                <small>보이는 그대로 홈페이지에 표시됩니다. 글자를 선택한 뒤 서식 버튼을 누르세요.</small>
              </div>
              <label v-if="!text(selected.content)" class="field full starter"><span>논문 소식인가요? <em>등록된 논문을 고르면 문장을 만들어 드립니다.</em></span>
                <select @change="writeFromPaper"><option value="">논문 선택</option><optgroup v-for="(group, at) in recentPapers" :key="group.label" :label="group.label"><option v-for="(paper, index) in group.items" :key="index" :value="`${at}:${index}`">{{ paper.index }}. {{ paper.title }}</option></optgroup></select>
              </label>
              <label class="field"><span>날짜</span><input v-model="selected.date" placeholder="Dec. 2026" /></label>
              <label class="field"><span>번호</span><input v-model.number="selected.index" type="number" /></label>
            </div>

            <div v-else-if="section === 'members'" class="fields">
              <div class="field full portrait">
                <img v-if="selected.image" :src="selected.image" alt="" /><span v-else class="portrait-empty" aria-hidden="true">사진</span>
                <div class="field"><label for="member-image">사진</label><div class="asset-input"><input id="member-image" v-model="selected.image" type="url" placeholder="https://…" /><label class="button upload">{{ uploadingAsset('member-image', 'image') ? "올리는 중…" : "사진 올리기" }}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" :disabled="Boolean(uploading)" @change="uploadAsset($event, 'member-image', 'image')" /></label></div></div>
              </div>
              <label class="field"><span>영문 이름</span><input v-model="selected.name" data-first-field /></label>
              <label class="field"><span>한글 이름</span><input v-model="selected.nameKo" /></label>
              <label class="field"><span>구분</span><select v-model="selected.group"><option v-for="group in memberGroups" :key="group" :value="group">{{ group }}</option></select></label>
              <label class="field"><span>이메일</span><input v-model="selected.email" type="email" /></label>
              <div class="field full"><label for="member-link">CV 또는 개인 웹사이트</label><div class="asset-input"><input id="member-link" v-model="selected.link" type="url" placeholder="https://…" /><label class="button upload">{{ uploadingAsset('member-cv', 'link') ? "올리는 중…" : "CV 올리기" }}<input type="file" accept="application/pdf,.pdf" :disabled="Boolean(uploading)" @change="uploadAsset($event, 'member-cv', 'link')" /></label></div><small>CV를 올리면 지금 입력된 주소가 바뀝니다.</small></div>
              <label class="field"><span>표시 문구 <em>선택</em></span><input v-model="selected.note" /></label>
              <label class="field"><span>기타 설명 <em>선택</em></span><input v-model="selected.description" /></label>
              <label class="field"><span>번호</span><input v-model.number="selected.index" type="number" /></label>
            </div>

            <div v-else-if="section === 'alumni'" class="fields">
              <label class="field full"><span>이름</span><input v-model="selected.name" data-first-field /></label>
              <label class="field full"><span>학위와 현재 소속</span><input v-model="selected.description" data-alumni-description placeholder="MS 2026 (Currently @ …)" /></label>
              <label class="field full"><span>링크 <em>선택</em></span><input v-model="selected.link" type="url" placeholder="https://…" /></label>
              <label class="field"><span>번호</span><input v-model.number="selected.index" type="number" /></label>
            </div>

            <div v-else-if="section === 'gallery'" class="fields">
              <label class="field full"><span>설명</span><input v-model="selected.caption" data-first-field placeholder="[2026.12] Event name" /><small>[연도.월] 이벤트 이름 형식으로 적습니다.</small></label>
              <div class="field full">
                <div class="photos-head"><strong>사진 {{ galleryImages(selected).length }}장</strong><small v-if="galleryImages(selected).length > 1">첫 사진이 대표로 표시됩니다.</small></div>
                <ol v-if="galleryImages(selected).length" class="photos">
                  <li v-for="(image, imageIndex) in galleryImages(selected)" :key="imageIndex">
                    <img v-if="image" :src="image" alt="" loading="lazy" /><span v-else class="photo-empty" aria-hidden="true"></span>
                    <input :value="image" type="url" placeholder="https://…" :aria-label="`사진 ${imageIndex + 1} 주소`" @input="updateGalleryImage(imageIndex, $event.target.value)" />
                    <span class="row-actions">
                      <button class="button quiet icon-only" type="button" :disabled="imageIndex === 0" :aria-label="`사진 ${imageIndex + 1} 앞으로 이동`" @click="moveGalleryImage(imageIndex, -1)"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.up"></svg></button>
                      <button class="button quiet icon-only" type="button" :disabled="imageIndex === galleryImages(selected).length - 1" :aria-label="`사진 ${imageIndex + 1} 뒤로 이동`" @click="moveGalleryImage(imageIndex, 1)"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.down"></svg></button>
                      <button class="button quiet icon-only danger" type="button" :aria-label="`사진 ${imageIndex + 1} 빼기`" @click="removeGalleryImage(imageIndex)"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.close"></svg></button>
                    </span>
                  </li>
                </ol>
                <div class="photo-actions"><label class="button upload">{{ uploadingAsset('gallery', 'images') ? "올리는 중…" : "사진 올리기" }}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple :disabled="Boolean(uploading)" @change="uploadGalleryImages" /></label><button class="button quiet" type="button" @click="addGalleryImageField">주소로 추가</button></div>
              </div>
              <label class="field"><span>번호</span><input v-model.number="selected.index" type="number" /></label>
            </div>

            <template v-else>
              <fieldset class="fields">
                <legend>기본 정보</legend>
                <label class="field full"><span>제목</span><textarea v-model="selected.title" data-first-field rows="2"></textarea></label>
                <label class="field full"><span>저자</span><textarea v-model="selected.author" rows="2" placeholder="First Author, Second Author."></textarea></label>
                <label class="field full"><span>학회·저널</span><input v-model="selected.venue" /></label>
                <label class="field"><span>발행 시기</span><input v-model="selected.date" placeholder="May 2027." /></label>
                <label class="field"><span>연도</span><input v-model.number="selected.year" type="number" /></label>
                <label class="field"><span>번호</span><input v-model.number="selected.index" type="number" /><small>학회 개최일 순서를 고려해 정합니다.</small></label>
              </fieldset>
              <fieldset>
                <legend>연구 태그</legend>
                <div class="tags"><button v-for="tag in tags" :key="tag" type="button" class="tag" :aria-pressed="Boolean(selected.tags?.includes(tag))" @click="toggleTag(tag)">{{ tagLabels[tag] }}</button></div>
              </fieldset>
              <fieldset class="fields">
                <legend>링크와 자료</legend>
                <template v-for="[key, label] in publicationLinkFields" :key="key">
                  <div v-if="primaryLinks.includes(key) || key in selected.link" class="field full"><label :for="`link-${key}`">{{ label }}</label><div class="asset-input"><input :id="`link-${key}`" v-model="selected.link[key]" type="url" placeholder="https://…" /><label v-if="['paper', 'slide', 'poster'].includes(key)" class="button upload">{{ uploadingAsset('publication', key) ? "올리는 중…" : "PDF 올리기" }}<input type="file" accept="application/pdf,.pdf" :disabled="Boolean(uploading)" @change="uploadAsset($event, 'publication', key)" /></label></div></div>
                </template>
                <div v-if="publicationLinkFields.some(([key]) => !primaryLinks.includes(key) && !(key in selected.link))" class="full more-links"><span>다른 링크 추가</span><template v-for="[key, label] in publicationLinkFields" :key="key"><button v-if="!primaryLinks.includes(key) && !(key in selected.link)" class="tag" type="button" @click="selected.link[key] = ''">{{ label.replace(" 링크", "") }}</button></template></div>
              </fieldset>
              <fieldset class="fields">
                <legend>성과</legend>
                <label class="checkbox full"><input type="checkbox" :checked="hasKImpact(selected)" @change="toggleKImpact($event.target.checked)" />{{ kImpactLabel }}</label>
                <label class="field"><span>수락률 (%)</span><input v-model.number="selected.acceptance_rate.AR" type="number" min="0" max="100" step="0.1" /></label>
                <label class="field"><span>Oral 수락률 (%)</span><input v-model.number="selected.oral_acceptance_rate.AR" type="number" min="0" max="100" step="0.1" /></label>
                <label class="field"><span>기타 통계 (%)</span><input v-model.number="selected.additional.AR" type="number" min="0" max="100" step="0.1" /></label>
                <label class="field"><span>수상</span><select :value="awardType(selected.award)" @change="setAwardType($event.target.value)"><option v-for="[value, label] in awardOptions" :key="value" :value="value">{{ label }}</option></select></label>
                <label v-if="awardType(selected.award)" class="field full"><span>수상 확인 링크 <em>선택</em></span><input v-model="selected.award[awardType(selected.award)]" type="url" placeholder="https://…" /></label>
                <label class="field full"><span>등재 정보</span><textarea :value="kImpactText(selected)" rows="2" placeholder="Q1, IF = 8.1" @change="setKImpactText($event.target.value)"></textarea><small>한 줄에 하나씩 적습니다.</small></label>
              </fieldset>
            </template>
          </form>

          <div v-else class="preview-panel" aria-label="공개 화면 미리보기">
                <div class="public-preview-wrap" :class="{ 'is-mobile': previewViewport === 'mobile' }">
                  <article class="public-preview site-preview">
                    <header class="site-nav"><img class="site-logo" src="https://s3.ap-northeast-2.amazonaws.com/hcc.hanyang.ac.kr/image/hccl_logo(white+width_add).png" alt="HCC Lab" /><strong>HANYANG <em>HUMAN-CENTERED</em> COMPUTING LAB</strong><nav aria-label="공개 홈페이지 메뉴"><span>HOME</span><span>MEMBERS</span><span>PUBLICATIONS</span><span>COURSES</span><span>GALLERY</span></nav><i aria-hidden="true"></i></header>
                    <div v-if="section === 'news'" class="site-content site-news">
                      <h2 class="site-section-title">Recent News</h2>
                      <div class="site-news-row"><time>[{{ selected.date }}]&nbsp;</time><span v-html="selected.content"></span></div>
                    </div>
                    <div v-else-if="isPublication" class="site-content site-publication">
                      <h2 class="site-page-title">PUBLICATIONS</h2>
                      <section class="site-filter"><strong>TOPIC</strong><div><span class="site-topic active">Show All</span><span v-for="tag in selected.tags" :key="tag" class="site-topic">{{ tagLabels[tag] || tag }}</span></div></section>
                      <section class="site-filter"><strong>TYPE</strong><div><span class="site-topic type" :class="{ active: section === 'domestic' }">Domestic</span><span class="site-topic type" :class="{ active: section === 'international' }">International</span></div></section>
                      <h3 class="site-year">{{ selected.year }}</h3>
                      <div class="site-paper"><span>[{{ selected.index }}]&nbsp;</span><strong>{{ selected.title }}</strong><p>{{ selected.author }}</p><i>{{ selected.venue }}&nbsp;{{ selected.date }}</i><div class="site-paper-links"><a v-for="[key, label] in publicationLinkFields" v-show="selected.link?.[key]" :key="key" :href="selected.link[key]" target="_blank">[{{ label.replace(' 링크', '').replace('논문 PDF·공식', 'Paper') }}]</a></div><div class="site-paper-tags"><span v-for="tag in selected.tags" :key="tag">{{ tagLabels[tag] || tag }}</span></div></div>
                    </div>
                    <div v-else-if="section === 'members'" class="site-content site-members">
                      <h2>{{ selected.group }}</h2><div class="site-member-card"><img v-if="selected.image" :src="selected.image" :alt="selected.name" /><div v-else class="site-member-placeholder">{{ selected.name?.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() }}</div><strong>{{ selected.name }}</strong><span>{{ selected.nameKo }}</span><small v-if="selected.note">{{ selected.note }}</small><div><span v-if="selected.email" class="site-contact">✉</span><span v-if="selected.link" class="site-contact">↗</span></div></div>
                    </div>
                    <div v-else-if="section === 'alumni'" class="site-content site-alumni">
                      <h2>Alumni</h2><p><a v-if="selected.link" :href="selected.link" target="_blank">{{ selected.name.replace(/&nbsp;/g, '').trim() }}</a><strong v-else>{{ selected.name.replace(/&nbsp;/g, '').trim() }}</strong><span>&nbsp;|&nbsp; {{ selected.description }}</span></p>
                    </div>
                    <div v-else class="site-content site-gallery">
                      <div class="site-gallery-card">
                        <div class="site-gallery-media">
                          <img v-if="galleryPreviewImage()" :src="galleryPreviewImage()" :alt="selected.caption" />
                          <template v-if="galleryImages(selected).length > 1">
                            <button class="site-gallery-nav previous" type="button" :aria-label="`${selected.caption} 이전 사진`" @click="stepGalleryPreview(-1)">‹</button>
                            <button class="site-gallery-nav next" type="button" :aria-label="`${selected.caption} 다음 사진`" @click="stepGalleryPreview(1)">›</button>
                            <span class="site-gallery-count">{{ galleryPreviewIndex + 1 }} / {{ galleryImages(selected).length }}</span>
                          </template>
                        </div>
                        <div class="site-gallery-caption">{{ selected.caption }}</div>
                      </div>
                    </div>
                  </article>
                </div>
          </div>
        </section>
        <p v-else class="empty">항목이 없습니다. 추가를 눌러 시작하세요.</p>
      </div>
    </main>

    <div class="toast-region" aria-live="polite">
      <Transition name="toast"><div v-if="toast" class="toast" :class="toast.tone"><span>{{ toast.message }}</span><button v-if="toast.action" type="button" @click="runToastAction">{{ toast.action }}</button><button v-else type="button" class="toast-close" aria-label="알림 닫기" @click="toast = null"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" v-html="icons.close"></svg></button></div></Transition>
    </div>
  </div>
</template>
