// Sends anyone who isn't logged in to the login page, remembering where they
// were headed. That includes people who are still signed in to Firebase: the
// login cookies last about an hour, so opening a bookmark after that looks
// logged out to the server. pages/auth/index.vue sends them straight back once
// Firebase has restored their session.
export default defineNuxtRouteMiddleware((to) => {
  const userStore = useUserStore()
  if (!userStore.isAuthenticated) {
    return navigateTo({ path: '/auth', query: { redirect: to.fullPath } })
  }
})
