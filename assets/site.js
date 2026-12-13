(() => {
  const assets = new URL(".", document.currentScript.src);

  const query = new URLSearchParams(location.search);
  const language = document.querySelector(".language");
  const shared = document.body.dataset.original === "en";
  const pt = document.documentElement.lang === "pt-BR" || (shared && query.get("lang") === "pt");

  // Keep the original English text of posts without a Portuguese edition.
  if (shared && pt) {
    document.documentElement.lang = "pt-BR";
    document.querySelector("article").lang = "en";
    document.querySelector(".skip").textContent = "Pular para o conteúdo";
    document.querySelector('.top nav a[href$="about.html"]').textContent = "sobre";
    document.querySelector(".bottom a").textContent = "todos os posts";
    for (const link of document.querySelectorAll(".brand, .top nav:not(.language) a, .post-meta a, .bottom a")) {
      const target = new URL(link.href);
      if (target.origin !== location.origin) continue;
      link.href = new URL("../pt/" + target.pathname.split("/").pop() + target.search + target.hash, assets);
    }
    for (const link of document.querySelectorAll(".post-content a[hreflang=en]")) {
      const target = new URL(link.href);
      if (target.origin !== location.origin || !target.pathname.startsWith("/posts/")) continue;
      target.searchParams.set("lang", "pt");
      link.href = target;
    }
    language.setAttribute("aria-label", "Idioma");
    language.querySelector("[lang=en]").removeAttribute("aria-current");
    language.querySelector("[lang=pt-BR]").setAttribute("aria-current", "true");
    const note = document.createElement("span");
    note.lang = "pt-BR";
    note.textContent = "artigo em inglês";
    document.querySelector(".post-meta").append(note);
  }

  // Each edition is an ordinary link. Carry the current section and filter across.
  function updateEditions() {
    for (const link of language.querySelectorAll("a")) {
      const url = new URL(link.href);
      url.hash = location.hash;
      const tag = new URLSearchParams(location.search).get("tag");
      if (tag) url.searchParams.set("tag", tag);
      else url.searchParams.delete("tag");
      link.href = url.href;
    }
  }
  updateEditions();
  window.addEventListener("hashchange", updateEditions);

  const avatar = document.querySelector(".avatar");
  if (avatar) {
    const photo = avatar.querySelector(".photo");
    avatar.disabled = false;
    avatar.addEventListener("click", () => {
      const ascii = photo.src.endsWith("/ascii.png");
      photo.src = new URL(ascii ? "perfil/davi.png" : "perfil/ascii.png", assets);
      photo.alt = ascii
        ? (pt ? "Davi no computador" : "Davi at his laptop")
        : (pt ? "Davi em ASCII art" : "ASCII portrait of Davi");
      avatar.setAttribute("aria-label", photo.alt + ". " + avatar.title);
    });
  }

  const filters = document.querySelector(".filters");
  if (!filters) return;

  const find = document.querySelector(".find");
  const search = document.querySelector("#search-box");
  const input = document.querySelector("#query");
  const empty = document.querySelector("#no-posts");
  const random = document.querySelector("[data-random]");
  const normal = str => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const posts = Array.from(document.querySelectorAll(".post-list li"), el => ({
    el, tags: Array.from(el.querySelectorAll("[data-tag]"), link => link.dataset.tag),
    title: normal([...el.querySelectorAll("a")].map(a => a.textContent).join(" ")),
  }));
  const tags = [...new Set(posts.flatMap(post => post.tags))];
  const readTag = () => {
    const tag = new URL(location.href).searchParams.get("tag");
    return tags.includes(tag) ? tag : "";
  };
  let current = readTag();

  function display() {
    updateEditions();
    const terms = normal(input.value.trim()).split(/\s+/);
    let found = 0;
    for (const post of posts) {
      const show = (!current || post.tags.includes(current)) &&
        terms.every(term => post.title.includes(term));
      post.el.hidden = !show;
      if (show) found++;
    }
    for (const button of filters.children) {
      button.setAttribute("aria-pressed", String(button.dataset.tag === current));
    }
    document.querySelector("#count").textContent = found + (found === 1 ? " post" : " posts");
    empty.hidden = found !== 0;
    random.hidden = found < 2;
  }
  function select(tag) {
    if (current === tag) return;
    current = tag;
    const url = new URL(location.href);
    if (tag) url.searchParams.set("tag", tag);
    else url.searchParams.delete("tag");
    history.pushState(null, "", url);
    display();
  }
  for (const tag of ["", ...tags]) {
    const button = document.createElement("button");
    button.textContent = tag || (pt ? "todos" : "all");
    button.dataset.tag = tag;
    const count = document.createElement("small");
    count.textContent = posts.filter(post => !tag || post.tags.includes(tag)).length;
    button.append(count);
    button.onclick = () => select(tag);
    filters.append(button);
  }
  function toggleSearch(open) {
    search.hidden = !open;
    find.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
    else {
      input.value = "";
      display();
      find.focus();
    }
  }
  random.onclick = () => {
    const matches = posts.filter(post => !post.el.hidden);
    const pick = matches[Math.floor(Math.random() * matches.length)];
    pick?.el.querySelector(".post-link").click();
  };
  input.oninput = display;
  find.onclick = () => toggleSearch(search.hidden);
  document.querySelector(".close").onclick = () => toggleSearch(false);
  empty.querySelector("button").onclick = () => {
    select("");
    toggleSearch(false);
  };
  window.addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (event.key === "/" && event.target !== input) {
      event.preventDefault();
      toggleSearch(true);
    } else if (event.key === "Escape" && !search.hidden) toggleSearch(false);
  });
  window.addEventListener("popstate", () => { current = readTag(); display(); });
  window.addEventListener("pageshow", display);
  filters.hidden = find.hidden = false;
  display();
})();
