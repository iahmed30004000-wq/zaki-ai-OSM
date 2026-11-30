self.__MIDDLEWARE_MATCHERS = [
  {
    "regexp": "^(?:\\/(_next\\/data\\/[^/]{1,}))?(?:\\/((?!_next\\/static|_next\\/image|favicon.ico|manifest.webmanifest|offline.html|icons\\/|.*.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|webmanifest|html)$).*))(\\.json|\\.rsc|\\.segments\\/.+\\.segment\\.rsc)?[\\/#\\?]?$",
    "originalSource": "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|offline.html|icons/|.*.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|webmanifest|html)$).*)"
  }
];self.__MIDDLEWARE_MATCHERS_CB && self.__MIDDLEWARE_MATCHERS_CB()