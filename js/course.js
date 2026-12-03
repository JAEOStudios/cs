/* Builds a course page from a GitHub repo.

   Each course page has <main id="course" data-repo="Owner/Repo" ...>, and
   this script fills it with one collapsible section per folder, each one
   listing the files inside. Nothing about the folders is hard-coded, so
   adding a file or folder to the repo shows up here automatically.

   Settings on the <main> element:
     data-repo      Owner/Repo on GitHub (required)
     data-branch    branch to read, default "main"
     data-group     optional regex for grouping files inside a folder, with
                    one capture group, e.g. "Unit (\d+)-". Files that match
                    are grouped by what the brackets caught.
     data-group-label  text for each group heading, "$1" is the match,
                    e.g. "Unit $1". Ignored if the repo's README names the
                    topic (see topicNames below).
     data-open      name of a folder to start expanded, e.g. "Lessons"

   GitHub allows 60 API requests an hour per network without a login, and
   a whole classroom usually shares one network. To stay well under that,
   each page makes one request for the file list and one for recent
   changes, and each browser remembers the answer for 15 minutes. */

(function () {
  const main = document.getElementById("course");
  if (!main) return;

  const repo = main.dataset.repo;
  const branch = main.dataset.branch || "main";
  const groupPattern = main.dataset.group ? new RegExp(main.dataset.group) : null;
  const groupLabel = main.dataset.groupLabel || "$1";
  const openFolder = main.dataset.open || "";
  const CACHE_MINUTES = 15;

  const out = document.getElementById("folders");
  const status = document.getElementById("status");
  const filterBox = document.getElementById("filter");
  const jumpList = document.getElementById("jump");
  const commitList = document.getElementById("commits");

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const byName = (a, b) => collator.compare(a, b);

  // Files to leave off the page. The empty README placeholders that keep
  // folders alive in git aren't useful to students.
  const HIDDEN = /^(readme(\.md|\.txt)?|\.gitkeep|\.gitignore|\.ds_store|desktop\.ini)$/i;


  /* ----- Fetching, with a short cache ------------------------------------ */

  function cacheGet(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && Date.now() - saved.time < CACHE_MINUTES * 60000) return saved.data;
    } catch (e) { /* storage blocked or empty; just fetch */ }
    return null;
  }

  function cacheSet(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify({ time: Date.now(), data: data }));
    } catch (e) { /* storage full or blocked; skip caching */ }
  }

  async function getJSON(url) {
    const key = "cs:" + url;
    const cached = cacheGet(key);
    if (cached) return cached;
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status === 403 ? "rate" : "HTTP " + res.status);
    const data = await res.json();
    cacheSet(key, data);
    return data;
  }

  async function getText(url) {
    const key = "cs:" + url;
    const cached = cacheGet(key);
    if (cached !== null) return cached;
    const res = await fetch(url);
    const text = res.ok ? await res.text() : "";
    cacheSet(key, text);
    return text;
  }


  /* ----- Links ----------------------------------------------------------- */

  const enc = (path) => path.split("/").map(encodeURIComponent).join("/");
  const blobUrl = (path) => `https://github.com/${repo}/blob/${branch}/${enc(path)}`;
  const treeUrl = (path) => `https://github.com/${repo}/tree/${branch}/${enc(path)}`;
  const rawUrl = (path) => `https://raw.githubusercontent.com/${repo}/${branch}/${enc(path)}`;

  // Microsoft's free viewer opens public Office files in the browser, so
  // students on Chromebooks can read slides without downloading them.
  const officeUrl = (path) =>
    "https://view.officeapps.live.com/op/view.aspx?src=" + encodeURIComponent(rawUrl(path));

  const OFFICE = ["pptx", "ppt", "docx", "doc", "xlsx", "xls"];
  const CODE = ["py", "js", "html", "css", "java", "c", "cpp", "sql", "txt", "md", "json", "csv"];

  function extOf(name) {
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  }


  /* ----- Building the tree ----------------------------------------------- */

  // Turns GitHub's flat list of paths into nested folders.
  function buildTree(items) {
    const root = { name: "", path: "", folders: {}, files: [] };
    for (const item of items) {
      const parts = item.path.split("/");
      const name = parts.pop();
      let node = root;
      for (const part of parts) {
        node.folders[part] = node.folders[part] ||
          { name: part, path: node.path ? node.path + "/" + part : part, folders: {}, files: [] };
        node = node.folders[part];
      }
      if (item.type === "tree") {
        node.folders[name] = node.folders[name] ||
          { name: name, path: item.path, folders: {}, files: [] };
      } else if (!HIDDEN.test(name)) {
        node.files.push({ name: name, path: item.path, size: item.size });
      }
    }
    return root;
  }

  function countFiles(node) {
    let n = node.files.length;
    for (const key in node.folders) n += countFiles(node.folders[key]);
    return n;
  }


  /* ----- Rendering ------------------------------------------------------- */

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "text") e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (const c of children || []) if (c) e.appendChild(c);
    return e;
  }

  // "Lesson A3-6 - Database Types [HL ONLY].pptx" becomes the title
  // "Lesson A3-6 - Database Types" with an HL badge beside it.
  function fileRow(file) {
    const ext = extOf(file.name);
    let title = file.name.replace(/\.[^.]+$/, "");
    const isHL = /\[HL ONLY\]/i.test(title);
    title = title.replace(/\s*\[HL ONLY\]/i, "");

    const kind = ["pptx", "docx", "pdf", "py"].includes(ext) ? ext : (CODE.includes(ext) ? "code" : "");
    const tag = el("span", { class: "tag " + kind, text: ext ? ext.toUpperCase() : "FILE" });

    const name = el("span", { class: "name" }, [
      el("a", { href: OFFICE.includes(ext) ? officeUrl(file.path) : blobUrl(file.path),
                target: "_blank", rel: "noopener", text: title }),
      isHL ? el("span", { class: "hl", text: "HL" }) : null,
    ]);

    const actions = el("span", { class: "actions" }, [
      OFFICE.includes(ext) ? el("a", { href: blobUrl(file.path), target: "_blank", rel: "noopener", text: "GitHub" }) : null,
      el("a", { href: rawUrl(file.path), download: file.name, text: "Download" }),
    ]);

    const li = el("li", {}, [tag, name, actions]);
    li.dataset.search = file.name.toLowerCase();
    return li;
  }

  function fileList(files) {
    return el("ul", { class: "files" }, files.sort((a, b) => byName(a.name, b.name)).map(fileRow));
  }

  // Splits a long folder into groups (units or topics) when the file names
  // follow a pattern. Short folders stay as one list.
  function groupedFiles(files, topics) {
    if (!groupPattern || files.length < 8) return [fileList(files)];

    const groups = {};
    const other = [];
    for (const f of files) {
      const m = f.name.match(groupPattern);
      if (m) (groups[m[1]] = groups[m[1]] || []).push(f);
      else other.push(f);
    }
    const keys = Object.keys(groups);
    if (keys.length < 2) return [fileList(files)];

    // Use the README's topic order when it has one, otherwise sort by name.
    const order = Object.keys(topics);
    keys.sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return byName(a, b);
    });

    // Each group is its own collapsible panel, so a 90-file folder opens to
    // a short list of topics instead of a wall of files.
    const panel = (label, list) => el("details", { class: "folder group" }, [
      el("summary", {}, [
        el("span", { text: label }),
        el("span", { class: "count", text: list.length === 1 ? "1 file" : list.length + " files" }),
      ]),
      el("div", { class: "folder-body" }, [fileList(list)]),
    ]);
    const nodes = keys.map((k) =>
      panel(topics[k] ? `${k} · ${topics[k]}` : groupLabel.replace("$1", k), groups[k]));
    if (other.length) nodes.push(panel("Other", other));
    return nodes;
  }

  function folderSection(node, info, isTop) {
    const total = countFiles(node);
    const body = el("div", { class: "folder-body" });

    if (isTop && info.descriptions[node.name]) {
      body.appendChild(el("p", { class: "desc", text: info.descriptions[node.name] }));
    }

    const subs = Object.keys(node.folders).sort(byName);
    for (const key of subs) body.appendChild(folderSection(node.folders[key], info, false));

    if (node.files.length) {
      for (const n of groupedFiles(node.files, info.topics)) body.appendChild(n);
    } else if (!subs.length) {
      body.appendChild(el("p", { class: "empty", text: "Nothing here yet." }));
    }

    const summary = el("summary", {}, [
      el("span", { text: node.name }),
      el("span", { class: "count", text: total === 1 ? "1 file" : total + " files" }),
    ]);

    const details = el("details", { class: "folder" }, [summary, body]);
    if (isTop) details.id = "f-" + node.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (node.name === openFolder) { details.open = true; details.dataset.startOpen = "1"; }
    return details;
  }


  /* ----- README parsing -------------------------------------------------- */

  // Pulls two things out of the repo's README, if it has them:
  //   "### Topic A1 - Computer Fundamentals"  -> topic names for grouping
  //   "## Lessons:" followed by a paragraph  -> a description for that folder
  function readReadme(text) {
    const topics = {};
    const descriptions = {};
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].match(/^#{2,4}\s*Topic\s+(\S+)\s*-\s*(.+?)\s*$/i);
      if (t) topics[t[1]] = t[2].replace(/\s*\(.*\)$/, "");
      const d = lines[i].match(/^##\s+(.+?):\s*$/);
      if (d) {
        let j = i + 1;
        const para = [];
        while (j < lines.length && !/^#/.test(lines[j])) {
          if (lines[j].trim()) para.push(lines[j].trim());
          j++;
        }
        if (para.length) descriptions[d[1]] = para.join(" ");
      }
    }
    return { topics: topics, descriptions: descriptions };
  }


  /* ----- Search ---------------------------------------------------------- */

  function applyFilter() {
    const q = filterBox.value.trim().toLowerCase();
    out.querySelectorAll("ul.files li").forEach((li) => {
      li.hidden = q && !li.dataset.search.includes(q);
    });
    out.querySelectorAll("details.folder").forEach((d) => {
      const any = d.querySelector("ul.files li:not([hidden])");
      d.hidden = q && !any;
      // Clearing the search puts folders back the way the page started.
      d.open = q ? !!any : d.dataset.startOpen === "1";
    });
  }


  /* ----- Recent changes -------------------------------------------------- */

  async function loadCommits() {
    if (!commitList) return;
    try {
      const commits = await getJSON(`https://api.github.com/repos/${repo}/commits?sha=${branch}&per_page=5`);
      commitList.innerHTML = "";
      for (const c of commits) {
        const msg = c.commit.message.split("\n")[0];
        const date = new Date(c.commit.author.date);
        commitList.appendChild(el("li", {}, [
          el("a", { href: c.html_url, target: "_blank", rel: "noopener", text: msg }),
          el("time", { datetime: c.commit.author.date,
                       text: date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) }),
        ]));
      }
    } catch (e) {
      commitList.innerHTML = "";
      commitList.appendChild(el("li", { text: "Couldn't load recent changes." }));
    }
  }


  /* ----- Go -------------------------------------------------------------- */

  async function load() {
    try {
      const [tree, readme] = await Promise.all([
        getJSON(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`),
        getText(rawUrl("README.md")),
      ]);
      const info = readReadme(readme);
      const root = buildTree(tree.tree);

      out.innerHTML = "";

      const tops = Object.keys(root.folders).sort(byName);
      for (const key of tops) {
        const section = folderSection(root.folders[key], info, true);
        out.appendChild(section);
        if (jumpList) {
          jumpList.appendChild(el("li", {}, [el("a", { href: "#" + section.id, text: key })]));
        }
      }

      // Files sitting at the top of the repo (syllabus, course guide, etc.)
      if (root.files.length) {
        const general = { name: "Course Documents", path: "", folders: {}, files: root.files };
        const section = folderSection(general, info, true);
        section.open = true;
        section.dataset.startOpen = "1";
        out.insertBefore(section, out.firstChild);
        if (jumpList) {
          jumpList.insertBefore(el("li", {}, [el("a", { href: "#" + section.id, text: "Course Documents" })]), jumpList.firstChild);
        }
      }

      status.hidden = true;
      filterBox.hidden = false;
      filterBox.addEventListener("input", applyFilter);

      // Jumping to a folder from the sidebar opens it.
      if (jumpList) {
        jumpList.addEventListener("click", (e) => {
          const a = e.target.closest("a");
          if (a) { const d = document.querySelector(a.getAttribute("href")); if (d) d.open = true; }
        });
      }
    } catch (e) {
      status.textContent = e.message === "rate"
        ? "GitHub is limiting requests from this network right now. Try again in a few minutes, or "
        : "The file list didn't load. Try refreshing, or ";
      status.appendChild(el("a", { href: `https://github.com/${repo}`, text: "browse the repo on GitHub" }));
      status.appendChild(document.createTextNode("."));
    }
  }

  load();
  loadCommits();
})();
