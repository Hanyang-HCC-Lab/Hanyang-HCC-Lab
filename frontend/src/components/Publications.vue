<script>
import publicationInternational from "../publications.json";
import publicationDomestic from "../publications_domestic.json";
import { matchesTerms, searchTerms } from "../utils/paperSearch";
import { TOPICS } from "../utils/topics";

// https://s3.ap-northeast-2.amazonaws.com/hcc.hanyang.ac.kr/contents/publications.json

// 논문이 많은 주제부터 표시 (국제+국내 합산이라 Type을 바꿔도 순서가 유지됨)
const papers = [...publicationInternational, ...publicationDomestic];
const paperCount = (key) => papers.filter((paper) => paper.tags.includes(key)).length;
const topics = [...TOPICS].sort((a, b) => paperCount(b.key) - paperCount(a.key));

export default {
  data() {
    return {
      publications: publicationInternational,
      pubInternational: publicationInternational,
      pubDomestic: publicationDomestic,
      topics,
      query: "",
      showTopic: "all",
      international: true,
    };
  },

  methods: {
    // 연도별 논문 목록. 선택한 주제에 맞는 논문이 없는 연도는 제외
    byYear(papers) {
      const shown = papers.filter((paper) => this.showTopic === "all" || paper.tags.includes(this.showTopic));
      return [...new Set(shown.map((paper) => paper.year))].map((year) => ({
        year,
        papers: shown.filter((paper) => paper.year === year),
      }));
    },

    clearSearch() {
      this.query = "";
      this.showTopic = "all";
      this.$refs.search.focus();
    },

    changeTopic(targetTopic) {
      this.showTopic = targetTopic;
    },

    // The admin editor initializes optional fields as empty objects.  Only
    // render a metadata row when its actual value has been filled in.
    hasValue(value) {
      return value !== undefined && value !== null && String(value).trim() !== "";
    },

    hasAward(award) {
      return Boolean(
        award &&
          [
            "best_paper",
            "grand_paper",
            "outstanding_paper",
            "honorable_mention",
            "best_presentation",
            "new_challenge",
          ].some((key) => this.hasValue(award[key]))
      );
    },

    hasLink(link) {
      return Boolean(link && Object.values(link).some((value) => this.hasValue(value)));
    },

    changeType() {
      if (this.international == true) {
        this.publications = this.pubDomestic;
      } else {
        this.publications = this.pubInternational;
      }

      this.international = !this.international;
    },

    changeTypeToTaget(targetType) {
      if (targetType == "domestic") {
        this.publications = this.pubDomestic;
        this.international = false;
      } else {
        this.publications = this.pubInternational;
        this.international = true;
      }
    },
  },

  computed: {
    terms() {
      return searchTerms(this.query);
    },
    years() {
      return this.byYear(this.publications.filter((paper) => matchesTerms(paper, this.terms)));
    },
    typeName() {
      return this.international ? "International" : "Domestic";
    },
    // 선택하지 않은 Type에도 검색 결과가 있으면 그 이름 (없으면 빈 문자열)
    otherType() {
      if (!this.terms.length) return "";
      const papers = this.international ? this.pubDomestic : this.pubInternational;
      if (!this.byYear(papers.filter((paper) => matchesTerms(paper, this.terms))).length) return "";
      return this.international ? "Domestic" : "International";
    },
    searchStatus() {
      if (!this.terms.length) return "";
      const count = this.years.reduce((sum, { papers }) => sum + papers.length, 0);
      return `${count} ${count === 1 ? "paper" : "papers"} found in ${this.typeName}`;
    },
  },
};
</script>

<template>
  <div class="container mt-4 publications" style="width: 75%">
    <!-- Start Topic Filter -->
    <div class="title-row">
    <div
        class="mb-3"
        style="
          font-size: 1.9rem;
          font-family: 'Noto Sans KR', sans-serif;
          font-weight: 700;
        "
      >
      PUBLICATIONS 
      <span>
              <a
                type="button"
                class="mb-1 btn btn-circle btn-dark btn-sm me-1"
                href="https://scholar.google.co.kr/citations?hl=en&user=9c9apWIAAAAJ"
                target="_blank"
                style="border-radius: 3rem;"
              >
                <font-awesome-icon icon="fa-solid fa-graduation-cap" size="xs" />
              </a>
      </span>
      <span>
              <a
                type="button"
                class="mb-1 btn btn-circle btn-dark btn-sm me-1"
                href="https://www.youtube.com/@hanyanghuman-centeredcomputing"
                target="_blank"
                style="border-radius: 3rem;"
              >
                <font-awesome-icon icon="fa-solid fa-video" size="xs" />
              </a>
      </span>
      </div>
    <div class="paper-search" :class="{ open: query }" role="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4" /></svg>
      <!-- v-model은 한글 조합 중에 갱신되지 않아 input 이벤트를 직접 사용 -->
      <input
        ref="search"
        :value="query"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        placeholder="Title, author, venue"
        aria-label="Search publications by title, author, or venue"
        @input="query = $event.target.value"
        @keydown.enter="$event.target.blur()"
      />
      <span class="visually-hidden" role="status">{{ searchStatus }}</span>
    </div>
    </div>
    <div class="filter" role="group" aria-labelledby="filter-topic">
      <h2 id="filter-topic">Topic</h2>
      <div class="filter-options">
        <button type="button" :aria-pressed="showTopic === 'all'" @click="changeTopic('all')">All</button>
        <button
          v-for="topic in topics"
          :key="topic.key"
          type="button"
          :aria-pressed="showTopic === topic.key"
          @click="changeTopic(topic.key)"
        >
          <i :style="{ backgroundColor: topic.color }" aria-hidden="true"></i>{{ topic.label }}
        </button>
      </div>
    </div>
    <!-- Pub Type (Domestic/International) -->
    <div class="filter filter-type" role="group" aria-labelledby="filter-type">
      <h2 id="filter-type">Type</h2>
      <div class="filter-options">
        <button type="button" :aria-pressed="international" @click="changeTypeToTaget('international')">International</button>
        <button type="button" :aria-pressed="!international" @click="changeTypeToTaget('domestic')">Domestic</button>
      </div>
    </div>

    <!-- End Topic Filter -->
    <p v-if="terms.length && !years.length" class="no-papers">No papers found in {{ typeName }}.</p>
    <p v-if="otherType || (terms.length && !years.length)" class="search-next">
      <button v-if="otherType" type="button" @click="changeTypeToTaget(otherType.toLowerCase())">{{ years.length ? "Also found in" : "See results in" }} {{ otherType }} <span aria-hidden="true">→</span></button>
      <button v-else type="button" @click="clearSearch">Clear search</button>
    </p>
    <div class="mb-4" v-for="{ year, papers } in years" :key="year">
      <span
        style="
          font-size: 2rem;
          font-family: 'Noto Sans KR', sans-serif;
          font-weight: 700;
        "
        >{{ year }}</span
      >
      <!-- Start Publications Form -->
      <div class="mb-4">
        <transition-group name="fade" :css="!terms.length">
          <div
            v-for="paper in papers"
            :key="paper.index"
            class="item-content mt-1 mb-2 paper"
          >
            <span class="h5">[{{ paper.index }}]&nbsp;</span>

            <span v-if="paper.link" class="h5">
              <a
                v-if="paper.link.paper"
                :href="paper.link.paper"
                target="_blank"
                style="color: black; font-weight: bold"
                >{{ paper.title }}</a
              >

              <span
                v-if="!paper.link.paper"
                style="color: black; font-weight: bold"
                >{{ paper.title }}</span
              > </span
            ><span
              v-if="!paper.link"
              class="h5"
              style="color: black; font-weight: bold"
              >{{ paper.title }}</span
            ><br />
            <span class="h6">{{ paper.author }}</span
            >
            <v v-if="paper.venue"><br /></v>
            <i>{{ paper.venue }}</i>&nbsp;<i>{{ paper.date }}</i>
            

            <!-- KImpact 존재하면 표출-->
            <span class="h7" style="color: red" v-if="paper.kImpact && paper.kImpact.length"
              ><i
                >&nbsp;[<span
                  class="h7"
                  style="color: red"
                  v-html="paper.kImpact"
                ></span
                >]</i
              ></span
            >
            <!-- AR 존재하면 표출-->
            <span class="h7" style="color: #a9a9a9" v-if="hasValue(paper.acceptance_rate && paper.acceptance_rate.AR)"
              ><i>
                Acceptance Rate:
                <span
                  class="h7"
                  style="color: #a9a9a9"
                  v-html="paper.acceptance_rate.AR"
                ></span
                >%<span v-if="paper.acceptance_rate.note"> ({{ paper.acceptance_rate.note }})</span></i
              >
            </span>
            <!-- Oral AR 존재하면 표출-->
            <!-- AR 값이 존재하고 0보다 클 때 -->
            <span class="h7" style="color: #a9a9a9" v-if="paper.oral_acceptance_rate && paper.oral_acceptance_rate.AR > 0">
              <i>
                <span style="color: black;"> Accepted as Oral Presentation</span>
                (<span class="h7" style="color: #a9a9a9" v-html="paper.oral_acceptance_rate.AR"></span>% acceptance rate for oral-presentation papers)
              </i>
            </span>

            <!-- AR 값이 0일 때 -->
            <span class="h7" style="color: #a9a9a9" v-else-if="paper.oral_acceptance_rate && paper.oral_acceptance_rate.AR === 0">
              <i><span style="color: black;">[Accepted as Oral Presentation]</span></i>
            </span>

            
            <!-- Award 존재하면 표출-->
            <span class="h7" style="color: #999900" v-if="hasAward(paper.award)">
              <br />
              <!-- <font-awesome-icon icon="fas fa-medal" size="xs" /> -->
              <font-awesome-icon icon="fas fa-trophy" size="xs" />
              <span class="h7" v-if="hasValue(paper.award.best_paper)">
                <a :href="paper.award.best_paper" target="_blank" style="color: #999900"> Best Paper Award</a>
              </span>

              <span class="h7" v-if="hasValue(paper.award.grand_paper)">
                <a :href="paper.award.grand_paper" target="_blank" style="color: #999900"> Grand Paper Award</a>
              </span>

              <span class="h7" v-if="hasValue(paper.award.outstanding_paper)">
                <a :href="paper.award.outstanding_paper" target="_blank" style="color: #999900"> Outstanding Paper Award</a>
              </span>

              <span class="h7" v-if="hasValue(paper.award.honorable_mention)">
                <a :href="paper.award.honorable_mention" target="_blank" style="color: #999900"> Honorable Mention Award</a>
              </span>

              <span class="h7" v-if="hasValue(paper.award.best_presentation)">
                <a :href="paper.award.best_presentation" target="_blank" style="color: #999900"> Best Presentation Award</a>
              </span>

              <span class="h7" v-if="hasValue(paper.award.new_challenge)">
                <a :href="paper.award.new_challenge" target="_blank" style="color: #999900"> New Challenge Award</a>
              </span>
            
            </span>

            <!-- Link 존재하면 표출-->
            <span class="h7" style="color: red" v-if="hasLink(paper.link)">
              <br />
              <span class="h7" v-if="paper.link.ACM"
                ><a
                  :href="paper.link.ACM"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[ACM DL]</a
                ></span
              >

              <span class="h7" v-if="paper.link.DOI"
                ><a
                  :href="paper.link.DOI"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[DOI]</a
                ></span
              >

              <span class="h7" v-if="paper.link.IEEE"
                ><a
                  :href="paper.link.IEEE"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[IEEE DL]</a
                ></span
              >

              <span class="h7" v-if="paper.link.ACL"
                ><a
                  :href="paper.link.ACL"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[ACL Anthology]</a
                ></span
              >

              <span class="h7" v-if="paper.link.ECVA"
                ><a
                  :href="paper.link.ECVA"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[ECVA DL]</a
                ></span
              >

              <span class="h7" v-if="paper.link.slide"
                ><a
                  :href="paper.link.slide"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[Slides]</a
                ></span
              >

              <span class="h7" v-if="paper.link.poster"
                ><a
                  :href="paper.link.poster"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[Poster]</a
                ></span
              >

              <span class="h7" v-if="paper.link.presentation"
                ><a
                  :href="paper.link.presentation"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[Video presentation]</a
                ></span
              >

              <span class="h7" v-if="paper.link.demo"
                ><a
                  :href="paper.link.demo"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[Demo video]</a
                ></span
              >

              <span class="h7" v-if="paper.link.media"
                ><a
                  :href="paper.link.media"
                  target="_blank"
                  style="color: rgba(115, 177, 235)"
                  >[Media]</a
                ></span
              >
            </span>

            <div class="mt-2">
              <span v-for="tag in paper.tags" :key="tag.id">
                <label
                  class="paper-tag"
                  v-if="tag === 'hai'"
                  style="background-color: rgba(176, 226, 246)"
                  >Human-AI Interaction</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'vr'"
                  style="background-color: rgba(195, 195, 247)"
                  >VR/AR/XR</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'dm'"
                  style="background-color: rgba(250, 210, 182)"
                  >Data Mining</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'cv'"
                  style="background-color: rgba(238, 237, 164)"
                  >Computer Vision</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'fashion'"
                  style="background-color: rgba(150, 245, 201)"
                  >Fashion</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'social'"
                  style="background-color: rgba(247, 194, 230)"
                  >Social Computing</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'health'"
                  style="background-color: rgba(217, 236, 179)"
                  >Digital Health</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'nlp'"
                  style="background-color: rgba(180, 235, 40)"
                  >Natural Language Processing</label
                >
                <label
                  class="paper-tag"
                  v-if="tag === 'safety'"
                  style="background-color: rgba(255, 178, 190)"
                  >AI Safety</label
                >
              </span>
            </div>

            <br class="paper-gap" />
            <br class="paper-gap" />
          </div>
        </transition-group>
      </div>
      <!-- End Publications Form -->
    </div>
  </div>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=Didact+Gothic&display=swap");
@import url("https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,100;1,100&display=swap");

.paper-tag {
  /* font-family: "Didact Gothic", sans-serif; */
  font-family: "Roboto:ital", sans-serif;
  color: black;
  display: inline-block;
  font-weight: 700;
  line-height: 1.5;
  min-width: 1rem;

  text-align: center;
  text-decoration: none;
  vertical-align: middle;

  margin-right: 0.15rem !important;
  margin-bottom: 0.15rem !important;
  /* border: 1px solid transparent; */
  padding: 0.35rem 0.35rem;
  font-size: 0.75rem;
  border-radius: 0.4rem;
}

/* 제목 줄의 빈자리에 겹쳐 두어 아래 내용의 위치가 바뀌지 않음 */
.title-row { position: relative; }
.paper-search { height: 40px; position: absolute; right: 0; top: 2px; width: min(17rem, calc(100% - 20rem)); }
.paper-search svg { fill: none; height: 1.125rem; left: .85rem; pointer-events: none; position: absolute; stroke: #495057; stroke-linecap: round; stroke-width: 2; top: 50%; transform: translateY(-50%); width: 1.125rem; z-index: 1; }
.paper-search input { background: #fff; border: 1.5px solid #868e96; border-radius: 999px; color: #000; font-size: 1rem; height: 100%; padding: 0 .85rem 0 2.4rem; width: 100%; }
.paper-search input::placeholder { color: #5a6068; opacity: 1; }
.paper-search input:focus { border-color: #000; box-shadow: 0 0 0 1px #000; outline: 0; }
.no-papers { font-size: 1.125rem; margin-bottom: .75rem; }
.search-next { margin-bottom: 2rem; }
.search-next button { background: none; border: 0; color: #1d5392; font-weight: 600; min-height: 44px; padding: 0; text-decoration: underline; text-underline-offset: 3px; }
.filter { margin-bottom: 1rem; }
.filter-type { margin-bottom: 3rem; }
.filter-type:has(+ p) { margin-bottom: 1rem; }
.filter h2 { color: #000; font-size: 1.125rem; font-weight: 700; margin-bottom: .5rem; }
.filter-options { display: flex; flex-wrap: wrap; gap: .5rem; }
.filter-options button {
  align-items: center;
  background: #fff;
  border: 1.5px solid #868e96;
  border-radius: 999px;
  color: #000;
  display: inline-flex;
  font-size: 1rem;
  font-weight: 600;
  gap: .45rem;
  min-height: 40px;
  padding: 0 .9rem;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.filter-options i { border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .3); height: .8rem; width: .8rem; }
.filter-options button[aria-pressed="true"] { background: #000; border-color: #000; color: #fff; }
.filter-options button:focus-visible { outline: 2px solid #1d5392; outline-offset: 2px; }
@media (hover: hover) {
  .filter-options button[aria-pressed="false"]:hover { background: #f1f3f5; border-color: #000; }
}

.fade-enter-active {
  transition: opacity 0.8s ease;
}
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}


@media (max-width: 767.98px) {
  .publications { width: 100% !important; }
  .paper { margin-bottom: 1.75rem !important; }
  .paper-gap { display: none; }
  .paper .h5 { font-size: 1.0625rem; line-height: 1.4; }
  .paper .h6 { font-size: .9375rem; line-height: 1.5; }
  .paper-tag { font-size: .7rem; padding: .2rem .4rem; }
  /* 좁은 화면에서는 돋보기 버튼만 보이고, 누르거나 검색어가 있으면 제목 줄 전체로 넓어짐 */
  .paper-search { width: 40px; }
  .paper-search:focus-within, .paper-search.open { width: 100%; z-index: 2; }
  .paper-search svg { left: 11px; }
  .paper-search:not(:focus-within, .open) input { cursor: pointer; padding: 0; }
  .paper-search:not(:focus-within, .open) input::placeholder { color: transparent; }
  .filter-options button { font-size: .9375rem; padding: 0 .75rem; }
}
@media (max-width: 374.98px) {
  .title-row > :first-child { font-size: 1.5rem !important; }
}

</style>
