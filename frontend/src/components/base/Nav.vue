<style>
@import url("https://fonts.googleapis.com/css2?family=Archivo:wght@500&family=IBM+Plex+Sans:wght@600&display=swap");
</style>
<template>
  <nav
    class="navbar navbar-expand-lg navbar-dark fixed-top bg-black"
    id="mainNav"
  >
    <div class="container">
      <a
        class="navbar-brand"
        style="width: 3rem"
        href="/"
        aria-label="Home"
        @click="open($event, 'MainPage')"
        ><img
          alt=""
          style="width: 110%; height: auto"
          src="https://s3.ap-northeast-2.amazonaws.com/hcc.hanyang.ac.kr/image/hccl_logo(white+width_add).png"
      /></a>
      <button
        class="navbar-toggler"
        type="button"
        data-bs-toggle="collapse"
        data-bs-target="#navbarResponsive"
        aria-controls="navbarResponsive"
        aria-expanded="false"
        aria-label="Toggle navigation"
      >
        Menu
        <i class="fas fa-bars ms-1"></i>
      </button>
      <div class="collapse navbar-collapse" id="navbarResponsive" ref="menu">
        <p
          class="fs-4"
          style="
            margin: 0;
            color: white;
            font-family: 'IBM Plex Sans', sans-serif;
          "
        >
          HANYANG
          <span style="color: rgba(253, 193, 58)">HUMAN-CENTERED</span>
          COMPUTING LAB
        </p>
        <ul class="navbar-nav text-uppercase ms-auto py-4 py-lg-0">
          <li v-for="item in pages" :key="item.name" class="nav-item">
            <a
              class="nav-link"
              :href="item.path"
              :aria-current="item.name === page ? 'page' : undefined"
              @click="open($event, item.name)"
              >{{ item.label }}</a
            >
          </li>
        </ul>
      </div>
    </div>
  </nav>
</template>

<script>
import { Collapse } from "bootstrap";
import { PAGES } from "../../utils/pages";

export default {
  props: {
    page: String,
  },
  emits: ["changePage"],

  data() {
    return { pages: PAGES };
  },

  methods: {
    open(event, name) {
      // Cmd/Ctrl/Shift+클릭(새 탭, 새 창)은 브라우저에 맡김
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (this.$refs.menu.classList.contains("show")) {
        Collapse.getOrCreateInstance(this.$refs.menu, { toggle: false }).hide();
      }
      this.$emit("changePage", name);
    },
  },
};
</script>

<style scoped>
.nav-link {
  color: white;
}
@media (max-width: 991.98px) {
  .navbar-toggler { border-color: rgba(255, 255, 255, .5); color: #fff; min-height: 44px; }
  .navbar-nav .nav-link { padding: .75rem 0; }
  .navbar-nav .nav-link[aria-current="page"] { color: rgb(253, 193, 58); }
}
</style>