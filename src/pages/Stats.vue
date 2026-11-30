<script setup lang="ts">
defineOptions({ name: "Stats" });

import type {
  DailyPlayStats,
  HourlyPlayStats,
  LibraryStats,
  PlayHistoryOverview,
  TopAlbum,
  TopArtist,
  TopTrack,
} from "@shared/types/stats";
import { useFloatingPlayerBar } from "@/composables/useFloatingPlayerBar";
import { toast } from "@/composables/useToast";
import { useHistoryStore } from "@/stores/history";

const { isFloatingBar } = useFloatingPlayerBar();
const history = useHistoryStore();
const { t } = useI18n();

const libraryStats = ref<LibraryStats | null>(null);
const playStats = ref<PlayHistoryOverview | null>(null);
const daily = ref<DailyPlayStats[]>([]);
const hourly = ref<HourlyPlayStats[]>([]);
const topSongs = shallowRef<TopTrack[]>([]);
const topAlbums = shallowRef<TopAlbum[]>([]);
const topArtists = shallowRef<TopArtist[]>([]);
const loading = ref(true);

onMounted(async () => {
  try {
    await history.load();
    await history.syncStats();
    const [library, overview, historyDaily, hourlyHistory, songs, albums, artists] =
      await Promise.all([
        window.api.stats.getLibraryStats(),
        window.api.stats.getPlayHistoryOverview(),
        window.api.stats.getPlayHistoryDaily(90),
        window.api.stats.getPlayHistoryHourly(),
        window.api.stats.getTopTracks(10),
        window.api.stats.getTopAlbums(10),
        window.api.stats.getTopArtists(10),
      ]);
    libraryStats.value = library;
    playStats.value = overview;
    daily.value = historyDaily;
    hourly.value = hourlyHistory;
    topSongs.value = songs;
    topAlbums.value = albums;
    topArtists.value = artists;
  } catch (error) {
    console.warn("[stats] load failed:", error);
    toast.error(t("stats.loadFailed"));
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="h-full overflow-y-auto [scrollbar-gutter:stable]">
    <div
      class="mx-auto flex max-w-[1400px] flex-col gap-5 px-5 pt-2"
      :class="isFloatingBar ? 'pb-28' : 'pb-10'"
    >
      <!-- 曲库概览 -->
      <StatsOverview :stats="libraryStats" :play-stats="playStats" />
      <!-- 聆听足迹、播放时段与音质构成 -->
      <StatsHeatmap :daily="daily" :hourly="hourly" :stats="libraryStats" :loading="loading" />
      <!-- 最常听榜单 -->
      <StatsTopList
        :songs="topSongs"
        :albums="topAlbums"
        :artists="topArtists"
        :loading="loading"
      />
    </div>
  </div>
</template>
