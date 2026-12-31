<script>
import gallery from "../gallery.json";
import { photo, preloadPhoto } from "../utils/optimizedImage";

// 휴대폰에서 한 번에 보여줄 이벤트 수 (PC는 항상 전체 표시)
const MOBILE_STEP = 12;

export default {
  data() {
    return {
      gallery,
      activeImageByItem: {},
      loadedImages: {}, // The blurred preview is removed once its photo arrives.
      touchStartByItem: {},
      mobileLimit: MOBILE_STEP,
    };
  },
  computed: {
    hiddenOnMobile() {
      return Math.max(0, this.gallery.length - this.mobileLimit);
    },
  },
  methods: {
    showMoreOnMobile() {
      this.mobileLimit += MOBILE_STEP;
    },
    itemImages(item) {
      const images = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
      return images.length ? images : item.image ? [item.image] : [];
    },
    activeImageIndex(item) {
      const images = this.itemImages(item);
      if (!images.length) return 0;
      const current = Number(this.activeImageByItem[item.index]) || 0;
      return Math.min(current, images.length - 1);
    },
    activeImage(item) {
      return this.itemImages(item)[this.activeImageIndex(item)] || "";
    },
    photo,
    // Fetch the photos on either side so prev/next shows them at once.
    preloadNeighbors(item) {
      const images = this.itemImages(item);
      if (images.length < 2) return;
      const current = this.activeImageIndex(item);
      [1, -1].forEach((step) =>
        preloadPhoto(images[(current + step + images.length) % images.length], "gallery")
      );
    },
    stepImage(item, direction) {
      const images = this.itemImages(item);
      if (images.length < 2) return;
      const next = (this.activeImageIndex(item) + direction + images.length) % images.length;
      this.activeImageByItem[item.index] = next;
      this.preloadNeighbors(item);
    },
    handleTouchStart(item, event) {
      this.touchStartByItem[item.index] = event.changedTouches[0]?.clientX;
      this.preloadNeighbors(item);
    },
    handleTouchEnd(item, event) {
      const start = this.touchStartByItem[item.index];
      const end = event.changedTouches[0]?.clientX;
      delete this.touchStartByItem[item.index];
      if (!Number.isFinite(start) || !Number.isFinite(end) || Math.abs(end - start) < 45) return;
      this.stepImage(item, end < start ? 1 : -1);
    },
  },
};
</script>

<template>
  <div class="container mt-5 text-center" style="width: 100%">
    <div class="row">
      <div v-for="(item, position) in gallery"
        :key="item.index"
        class="col-md-4 text-center mb-3"
        :class="{ 'mobile-hidden': position >= mobileLimit }"
     >
        <div class="card img-wrapper">
          <div
            class="gallery-media"
            @pointerenter="preloadNeighbors(item)"
            @focusin="preloadNeighbors(item)"
            @touchstart.passive="handleTouchStart(item, $event)"
            @touchend.passive="handleTouchEnd(item, $event)"
          >
            <img
              :key="activeImage(item)"
              loading="lazy"
              decoding="async"
              v-bind="photo(activeImage(item), 'gallery')"
              :style="loadedImages[activeImage(item)] ? { background: 'none' } : {}"
              @load="loadedImages[activeImage(item)] = true"
              :alt="item.caption"
            />
            <template v-if="itemImages(item).length > 1">
              <button
                class="gallery-nav gallery-nav-prev"
                type="button"
                :aria-label="`${item.caption} 이전 사진`"
                @click="stepImage(item, -1)"
              >
                ‹
              </button>
              <button
                class="gallery-nav gallery-nav-next"
                type="button"
                :aria-label="`${item.caption} 다음 사진`"
                @click="stepImage(item, 1)"
              >
                ›
              </button>
              <span class="gallery-count" aria-live="polite">
                {{ activeImageIndex(item) + 1 }} / {{ itemImages(item).length }}
              </span>
            </template>
          </div>
          <div class="card-body">
            <span class="h6 card-text">{{ item.caption }}</span>
          </div>
        </div>
      </div>
    </div>
    <button v-if="hiddenOnMobile" class="gallery-more" type="button" @click="showMoreOnMobile">
      Show more ({{ hiddenOnMobile }})
    </button>
  </div>
</template>

<style scoped>
.img-wrapper { position: relative; width: 95%; height: 25rem; max-height: 95%; overflow: hidden; }
.gallery-media { background: #eef0f2; flex: 0 0 20rem; height: 20rem; overflow: hidden; position: relative; }
.gallery-media img { display: block; height: 100%; margin: auto; object-fit: contain; width: 100%; }
.gallery-nav {
  align-items: center;
  background: rgba(10, 17, 28, .72);
  border: 1px solid rgba(255, 255, 255, .55);
  border-radius: 50%;
  color: #fff;
  display: flex;
  font-size: 1.75rem;
  height: 2.45rem;
  justify-content: center;
  line-height: 1;
  opacity: .9;
  padding: 0 0 .15rem;
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  transition: background-color 140ms ease, opacity 140ms ease, scale 140ms ease;
  width: 2.45rem;
}
.gallery-nav:hover, .gallery-nav:focus-visible { background: rgba(10, 17, 28, .92); opacity: 1; }
.gallery-nav:active { scale: .94; }
.gallery-nav:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.gallery-nav-prev { left: .75rem; }
.gallery-nav-next { right: .75rem; }
.gallery-count {
  background: rgba(10, 17, 28, .72);
  border-radius: 999px;
  bottom: .7rem;
  color: #fff;
  font-size: .72rem;
  font-variant-numeric: tabular-nums;
  left: 50%;
  letter-spacing: .03em;
  padding: .28rem .62rem;
  position: absolute;
  transform: translateX(-50%);
}

.gallery-more { display: none; }

@media (max-width: 767.98px) {
  .mobile-hidden { display: none; }
  .img-wrapper { height: auto; max-height: none; width: 100%; }
  .gallery-media { aspect-ratio: 4 / 3; flex: none; height: auto; }
  .card-body { padding: .75rem; }
  .gallery-more { background: #000; border: 0; border-radius: 8px; color: #fff; display: block; font-weight: 700; margin: .5rem 0 2.5rem; min-height: 48px; width: 100%; }
  .gallery-more:active { background: #333; }
}

@media (hover: none) {
  .gallery-nav { height: 2.7rem; width: 2.7rem; }
}

@media (prefers-reduced-motion: reduce) {
  .gallery-nav { transition: none; }
}
</style>
