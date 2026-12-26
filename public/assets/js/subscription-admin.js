/* The public admin shell redirects to the separate Cloudflare Access-protected admin Worker. No credentials or bearer tokens are handled in browser storage. */
(() => {
  const target = "https://allhospital-admin.avnishahirwar.workers.dev/";
  const link = document.querySelector("[data-secure-admin-link]");
  if (link) link.setAttribute("href", target);
})();
