import { createRouter, createWebHashHistory } from "vue-router";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: "/onboarding",
      name: "onboarding",
      component: () => import("@/pages/Onboarding.vue"),
    },
    {
      path: "/agreement-update",
      name: "agreement-update",
      component: () => import("@/pages/AgreementUpdate.vue"),
    },
    {
      path: "/",
      component: () => import("@/layouts/MainLayout.vue"),
      children: [
        {
          path: "",
          name: "home",
          component: () => import("@/pages/Home.vue"),
        },
        {
          path: "history",
          name: "history",
          component: () => import("@/pages/History.vue"),
        },
        {
          path: "daily",
          name: "daily",
          component: () => import("@/pages/Daily.vue"),
        },
        {
          path: "collection/:source/:type/:id",
          name: "collection",
          component: () => import("@/pages/Collection.vue"),
        },
        {
          path: "artist/:source/:id",
          name: "artist",
          component: () => import("@/pages/Artist.vue"),
        },
        {
          path: "stats",
          name: "stats",
          component: () => import("@/pages/Stats.vue"),
        },
        {
          path: "search",
          name: "search",
          component: () => import("@/pages/Search.vue"),
        },
      ],
    },
  ],
});

export default router;
