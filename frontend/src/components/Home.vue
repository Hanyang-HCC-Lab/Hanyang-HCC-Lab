<template>
  <div id="wrap">
    <Nav :page="this.page" @changePage="changePage" />
    <transition name="fade" :css="animate">
      <MainPage v-show="page === 'MainPage'" />
    </transition>
    <transition name="fade" :css="animate">
      <Members v-show="page === 'Members'" />
    </transition>
    <transition name="fade" :css="animate">
      <Publications v-show="page === 'Publications'" />
    </transition>
    <transition name="fade" :css="animate">
      <Courses v-show="page === 'Courses'" />
    </transition>
    <transition name="fade" :css="animate">
      <Gallery v-show="page === 'Gallery'" />
    </transition>
    <!-- <button @click="changePage('Members')">CHANGE</button> -->
    <Footer />
  </div>
</template>

<style scoped>
#wrapper {
  min-height: 100%;
  position: relative;
  padding-bottom: 180px;
}

.fade-enter-active {
  transition: opacity 0.8s ease;
}
/* 이전 page가 남아 있으면 새 page가 그 아래에서 시작하므로 바로 숨김 */
.fade-leave-active {
  display: none;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

<script>
import Nav from "./base/Nav.vue";
import Footer from "./base/Footer.vue";
import MainPage from "./MainPage.vue";
import Members from "./Members.vue";
import Publications from "./Publications.vue";
import Courses from "./Courses.vue";
import Gallery from "./Gallery.vue";
import { pageFromPath, pathOf, titleOf } from "../utils/pages";

const SCROLL_KEY = "hcc-scroll:";

export default {
  components: {
    Nav,
    Footer,
    MainPage,
    Members,
    Publications,
    Courses,
    Gallery,
  },

  data() {
    // 주소(/members 등)에 해당하는 page로 시작
    return {
      page: pageFromPath(location.pathname),
      animate: true,
    };
  },

  methods: {
    changePage(value) {
      if (value !== this.page) {
        this.saveScroll();
        this.entryId = this.newEntryId();
        history.pushState({ id: this.entryId }, "", pathOf(value));
        this.animate = true;
        this.page = value;
        document.title = titleOf(value);
        scrollTo({ top: 0, behavior: "instant" }); // 새 page는 바로 맨 위에서 시작
      } else {
        this.scrollingTop(); // 보고 있는 page의 메뉴를 다시 누르면 위로 이동
      }
    },
    scrollingTop() {
      scrollTo({ top: 0, behavior: "smooth" });
    },

    // 브라우저의 뒤로/앞으로 가기: 보던 page와 스크롤 위치를 복원
    onPopState(event) {
      this.saveScroll();
      this.entryId = event.state?.id || this.newEntryId();
      if (!event.state?.id) history.replaceState({ id: this.entryId }, "");
      this.animate = false;
      this.page = pageFromPath(location.pathname);
      document.title = titleOf(this.page);
      this.$nextTick(this.restoreScroll);
    },
    newEntryId() {
      return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    },
    // 페이지를 떠나는 순간에는 배치가 바뀌어 scrollY가 어긋나므로 미리 기억
    trackScroll() {
      this.scrollTop = scrollY;
    },
    saveScroll() {
      try {
        sessionStorage.setItem(SCROLL_KEY + this.entryId, String(this.scrollTop));
      } catch {
        // 저장소를 쓸 수 없으면 위치 복원만 생략
      }
    },
    restoreScroll() {
      let top = 0;
      try {
        top = Number(sessionStorage.getItem(SCROLL_KEY + this.entryId)) || 0;
      } catch {
        // 저장소를 쓸 수 없으면 맨 위에서 시작
      }
      scrollTo({ top, behavior: "instant" });
    },
  },

  mounted() {
    history.scrollRestoration = "manual";
    this.entryId = history.state?.id || this.newEntryId();
    history.replaceState({ id: this.entryId }, "");
    document.title = titleOf(this.page);
    this.scrollTop = scrollY;
    addEventListener("scroll", this.trackScroll, { passive: true });
    addEventListener("popstate", this.onPopState);
    addEventListener("pagehide", this.saveScroll);
    this.$nextTick(this.restoreScroll);
  },

  beforeUnmount() {
    removeEventListener("scroll", this.trackScroll);
    removeEventListener("popstate", this.onPopState);
    removeEventListener("pagehide", this.saveScroll);
  },
};
</script>