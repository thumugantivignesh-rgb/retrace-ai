import {
  api,
  configure,
  demo,
  signedIn,
  login,
  logout,
  photoURL,
  type Item,
  type Workspace,
} from "./api.js";
import { bindPhoto } from "./photo.js";
const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const modal = $<HTMLDialogElement>("#modal"),
  content = $("#content");
let data: Workspace = {
  admin: false,
  reports: [],
  matches: [],
  cases: [],
  notifications: [],
};
const pics = new Map<string, string>();
const reports = () => data.reports;
const mine = () => reports().filter((r) => r.mine);
const reportPhoto = (r: Item) =>
  r.sampleImage
    ? "/assets/" + encodeURIComponent(r.sampleImage) + ".jpg"
    : pics.get(r.id) || "";
function privatePhotoMarkup(r: Item, className: string) {
  const src = reportPhoto(r);
  if (src)
    return (
      '<img loading="lazy" class="' +
      className +
      '" alt="" src="' +
      escapeHTML(src) +
      '">'
    );
  return r.hasPhoto
    ? '<img class="' + className + '" data-private-photo="' + r.id + '" alt="">'
    : "";
}
const pendingPhotos = new Map<string, Promise<string>>();
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const img = entry.target as HTMLImageElement,
      id = img.dataset.privatePhoto!;
    observer.unobserve(img);
    const generation = photoGeneration;
    let job = pendingPhotos.get(id);
    if (!job) {
      job = photoURL(id)
        .then((url) => {
          if (generation !== photoGeneration) {
            URL.revokeObjectURL(url);
            throw Error("Session changed.");
          }
          pics.set(id, url);
          return url;
        })
        .finally(() => pendingPhotos.delete(id));
      pendingPhotos.set(id, job);
    }
    void job
      .then((url) => {
        if (img.isConnected) img.src = url;
      })
      .catch(() => {
        img.alt = "Private photo unavailable";
      });
  }
});
let photoGeneration = 0;
function watchPhotos() {
  document
    .querySelectorAll<HTMLImageElement>("img[data-private-photo]")
    .forEach((img) => observer.observe(img));
}
const escapeHTML = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
let filter = "All items";
function draw() {
  observer.disconnect();
  const rows = reports().filter(
    (r) =>
      !r.closed &&
      (filter === "All items" || r.type === filter) &&
      [r.name, r.place, r.category, r.desc]
        .join(" ")
        .toLowerCase()
        .includes($<HTMLInputElement>("#query").value.trim().toLowerCase()),
  );
  $("#count").textContent =
    rows.length + " RECORD" + (rows.length === 1 ? "" : "S");
  $("#tabs").innerHTML = ["All items", "Lost", "Found"]
    .map(
      (x) => '<button aria-pressed="' + (x === filter) + '">' + x + "</button>",
    )
    .join("");
  $("#cards").innerHTML =
    rows
      .map(
        (r) =>
          '<button class="card" data-id="' +
          escapeHTML(r.id) +
          '"><span class="visual">' +
          (privatePhotoMarkup(r, "") ||
            '<b class="micro">' +
              escapeHTML(r.category.toUpperCase()) +
              "</b>") +
          '<span class="tag ' +
          (r.type === "Lost" ? "lost" : "") +
          '">' +
          r.type.toUpperCase() +
          '</span></span><span class="cardbody"><small>' +
          "RT–" +
          r.id.slice(0, 8).toUpperCase() +
          " / " +
          escapeHTML(r.category.toUpperCase()) +
          "</small><strong>" +
          escapeHTML(r.name) +
          "</strong><span>" +
          escapeHTML(r.place) +
          "</span></span></button>",
      )
      .join("") ||
    '<p class="empty">No reports match this search. Try a different item or location.</p>';
  watchPhotos();
}
function show(label: string, title: string, body: string) {
  content.innerHTML =
    '<div class="micro kicker"><i></i>' +
    label +
    '</div><h2 id="dialog-title">' +
    title +
    "</h2>" +
    body;
  modal.setAttribute("aria-labelledby", "dialog-title");
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function detail(r: Item) {
  show(
    escapeHTML(r.analysis),
    escapeHTML(r.name),
    privatePhotoMarkup(r, "detail-photo") +
      '<p class="micro">' +
      escapeHTML(r.id) +
      " · " +
      r.type.toUpperCase() +
      "</p><p>" +
      escapeHTML(r.desc) +
      "</p><p><b>Location</b> &nbsp;" +
      escapeHTML(r.place) +
      "</p>" +
      (r.date ? "<p><b>Date</b> &nbsp;" + escapeHTML(r.date) + "</p>" : "") +
      '<button class="primary" id="related">Report a related item ↗</button><button class="matches-back" data-matches>My matches →</button>',
  );
  watchPhotos();
  $("#related").onclick = () => start(r.type === "Found" ? "Lost" : "Found");
}
const categories = [
  "Electronics",
  "Bags",
  "Accessories",
  "Clothing",
  "Keys",
  "Other",
];
let workspaceReady = false;
function start(type = "Lost") {
  if (!signedIn() || !workspaceReady)
    throw Error("Sign in and load your workspace before reporting an item.");
  const id = crypto.randomUUID();
  let draft = {
    type,
    name: "",
    category: "Electronics",
    brand: "",
    color: "",
    desc: "",
    place: "",
    date: "",
    privateNote: "",
    photo: "",
  };
  function step(n: number) {
    const first = n === 1;
    show(
      "REPORT AN ITEM / 0" + n + " OF 02",
      first ? "What’s the item?" : "Where and when?",
      '<form id="entry">' +
        (first
          ? '<label>Report type<select name="type">' +
            ["Lost", "Found"]
              .map(
                (t) =>
                  "<option " +
                  (t === draft.type ? "selected" : "") +
                  ">" +
                  t +
                  "</option>",
              )
              .join("") +
            '</select></label><label>Item name<input required maxlength="80" name="name" value="' +
            escapeHTML(draft.name) +
            '" placeholder="e.g. Studio headphones"></label><label>Category<select name="category">' +
            categories
              .map(
                (t) =>
                  "<option " +
                  (t === draft.category ? "selected" : "") +
                  ">" +
                  t +
                  "</option>",
              )
              .join("") +
            '</select></label><label>Description<textarea required maxlength="500" name="desc" placeholder="Color, material, and other visible details">' +
            escapeHTML(draft.desc) +
            '</textarea></label><label>Brand (optional)<input name="brand" maxlength="60" value="' +
            escapeHTML(draft.brand) +
            '"></label><label>Color (optional)<input name="color" maxlength="48" value="' +
            escapeHTML(draft.color) +
            '"></label><div class="upload"><label for="photo">Item photo (optional)</label><input id="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-help"><small id="photo-help">JPEG, PNG or WebP · Up to 10 MB</small><img id="thumb" hidden alt="Selected item photo"><button type="button" id="remove-photo" hidden>Remove photo</button><span id="photo-status" role="status"></span></div>'
          : '<label>Location<input required maxlength="100" name="place" value="' +
            escapeHTML(draft.place) +
            '" placeholder="e.g. Central Library"></label><label>Date<input required name="date" type="date" value="' +
            escapeHTML(draft.date) +
            '"></label><label>Identifying detail (optional)<textarea name="privateNote" maxlength="250" placeholder="A detail to leave out of the archive">' +
            escapeHTML(draft.privateNote) +
            "</textarea></label><p>Your identifying detail stays private and can be reviewed by an administrator during a claim.</p>") +
        '<div class="actions">' +
        (!first
          ? '<button class="secondary" id="back" type="button">Back</button>'
          : "") +
        '<button class="primary">' +
        (first ? "Continue →" : "Save report ↗") +
        '</button></div><p role="alert" id="error"></p></form>',
    );
    const form = $<HTMLFormElement>("#entry");
    if (first) bindPhoto(form, draft);
    const snapshot = () =>
      Object.fromEntries(
        [...new FormData(form)].map(([k, v]) => [k, String(v).trim()]),
      );
    if (!first)
      $("#back").onclick = () => {
        Object.assign(draft, snapshot());
        step(1);
      };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!signedIn() || !workspaceReady) {
        $("#error").textContent = "Sign in before submitting a report.";
        return;
      }
      Object.assign(draft, snapshot());
      if ((first && (!draft.name || !draft.desc)) || (!first && !draft.place)) {
        $("#error").textContent = "Please add the missing details.";
        return;
      }
      if (first) {
        step(2);
        return;
      }
      const submit = form.querySelector<HTMLButtonElement>("button.primary")!;
      submit.disabled = true;
      submit.textContent = "Saving…";
      try {
        const r = await api<Item>("reports", "POST", { ...draft, id });
        await refresh();
        show(
          "REPORT SAVED",
          escapeHTML(r.name),
          "<p>Your report has been saved.</p>" +
            analysis(r) +
            '<button class="primary" data-dash>View my reports →</button>',
        );
      } catch (e) {
        $("#error").textContent = message(e);
        submit.disabled = false;
        submit.textContent = "Save report ↗";
      }
    };
  }
  step(1);
}
function analysis(r: Item) {
  const ranked = data.matches.filter(
    (m) => m.lost === r.id || m.found === r.id,
  );
  return (
    '<div class="analysis"><b>Match analysis</b>' +
    (ranked
      .map((m) => {
        const other = reports().find(
          (v) => v.id === (m.lost === r.id ? m.found : m.lost),
        );
        if (!other) return "";
        return (
          '<p><button class="match-link" data-detail="' +
          other.id +
          '">' +
          escapeHTML(other.name) +
          " ↗</button><br>" +
          escapeHTML(other.place) +
          " · " +
          m.score +
          " ranking points<br>Shared details: " +
          escapeHTML(m.reasons.join(", ")) +
          ".</p>" +
          (!demo
            ? '<button class="match-link" data-explain="' +
              m.id +
              '">Ask Gemini about this match</button>'
            : "") +
          (m.lost === r.id && !r.caseId && !other.caseId
            ? '<button class="primary" data-claim="' +
              m.id +
              '">Start ownership verification</button>'
            : "")
        );
      })
      .join("") || "<p>No close matches yet.</p>") +
    "</div>"
  );
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete request.";
function caseList() {
  return data.cases
    .map((c) => {
      const name =
        reports().find((r) => r.id === c.lost)?.name || "Item recovery";
      const claimant = mine().some((r) => r.id === c.lost);
      const answer =
        claimant && c.state === "VERIFICATION" && !c.locked
          ? '<form data-answer="' +
            c.id +
            '"><label>' +
            escapeHTML(c.question) +
            '<textarea required maxlength="500" name="answer"></textarea></label><button class="primary">Submit for review</button></form>'
          : "";
      const review =
        data.admin && c.state === "ADMIN REVIEW"
          ? '<button data-review="' + c.id + '">Review evidence →</button>'
          : "";
      const returned =
        data.admin && c.state === "HANDOVER"
          ? '<button data-action="returned" data-case="' +
            c.id +
            '">Confirm item returned</button>'
          : "";
      return (
        '<section class="case-block"><small>RECOVERY / ' +
        escapeHTML(c.state) +
        "</small><h3>" +
        escapeHTML(name) +
        "</h3><p>" +
        (c.locked
          ? "Verification attempts exhausted."
          : c.attempts + " of 3 verification attempts used.") +
        "</p>" +
        answer +
        review +
        returned +
        "</section>"
      );
    })
    .join("");
}
function myMatches() {
  show(
    "PERSONAL ARCHIVE",
    "My matches",
    caseList() +
      mine()
        .filter((r) => !r.closed)
        .map(
          (r) =>
            '<article class="report"><small>' +
            r.type.toUpperCase() +
            "</small><h3>" +
            escapeHTML(r.name) +
            "</h3>" +
            analysis(r) +
            "</article>",
        )
        .join("") ||
      '<p>File a lost or found report to see matches.</p><button class="primary" data-report>Report an item ↗</button>',
  );
}
function legacy() {
  try {
    const rows: unknown = JSON.parse(
      localStorage.getItem("retrace.reports.v1") || "[]",
    );
    if (!Array.isArray(rows) || !rows.length) return "";
    return (
      "<details><summary>Earlier reports on this device</summary><p>These records were saved by the earlier version. File a new report to share one with this archive.</p>" +
      rows
        .map(
          (r) =>
            "<p><b>" +
            escapeHTML(r?.name) +
            "</b> · " +
            escapeHTML(r?.place) +
            "<br>" +
            escapeHTML(r?.desc) +
            "</p>",
        )
        .join("") +
      "</details>"
    );
  } catch {
    return "";
  }
}
function dashboard() {
  const records = mine()
    .map(
      (r) =>
        '<article class="report"><small>' +
        escapeHTML(r.state) +
        (r.closed ? " / CLOSED" : "") +
        "</small><h3>" +
        escapeHTML(r.name) +
        "</h3><p>" +
        escapeHTML(r.place) +
        " · " +
        escapeHTML(r.date) +
        "</p><p>" +
        escapeHTML(r.privateNote) +
        '</p><button data-detail="' +
        r.id +
        '">View report</button> ' +
        (!r.caseId
          ? '<button data-toggle="' +
            r.id +
            '">' +
            (r.closed ? "Reopen report" : "Mark as resolved") +
            "</button>"
          : "") +
        "</article>",
    )
    .join("");
  const notices = data.notifications
    .map(
      (n) =>
        "<p>" +
        escapeHTML(n.text) +
        (n.read
          ? ""
          : ' <button class="case-action" data-read="' +
            n.id +
            '">Mark read</button>') +
        "</p>",
    )
    .join("");
  show(
    "PERSONAL DASHBOARD",
    "My reports",
    caseList() +
      (records || "<p>No reports in this account.</p>") +
      legacy() +
      '<button data-matches class="primary">My matches →</button>' +
      (notices ? "<h3>Notifications</h3>" + notices : ""),
  );
}
function session() {
  $("#session").innerHTML = demo
    ? "DEMO · Isolated campus archive · " +
      (data.admin ? "Administrator" : "Student") +
      " <button data-persona>Switch to demo " +
      (data.admin ? "student" : "administrator") +
      "</button>"
    : signedIn()
      ? "Signed in <button data-logout>Sign out</button>"
      : "<button data-login>Sign in with Google</button>";
}
async function refresh() {
  if (!signedIn()) return;
  workspaceReady = false;
  data = await api<Workspace>("workspace");
  workspaceReady = true;
  session();
  draw();
}
async function boot() {
  $("#count").textContent = "Loading archive…";
  try {
    await configure();
    session();
    if (signedIn()) await refresh();
    else $("#count").textContent = "Sign in to open the archive.";
  } catch (e) {
    $("#count").textContent = message(e);
    if (signedIn()) session();
    $("#session").insertAdjacentHTML("beforeend", " <button data-reload>Retry connection</button>");
  }
}
async function handle(b: HTMLButtonElement) {
  if (b.matches(".close")) {
    modal.close();
    return;
  }
  if (b.hasAttribute("data-reload")) {
    location.reload();
    return;
  }
  if (b.hasAttribute("data-guide")) {
    show(
      "FIELD GUIDE",
      "How it works",
      '<ol class="steps"><li>Report an item with its location, date and description.</li><li>Compare ranked suggestions in My matches. Scores measure shared attributes.</li><li>Answer an ownership question. An administrator checks the evidence before coordinating handover and recording the return.</li></ol>',
    );
    return;
  }
  if (b.hasAttribute("data-login") || !signedIn()) {
    await login();
    return;
  }
  if (b.hasAttribute("data-logout")) {
    await logout();
    return;
  }
  if (b.hasAttribute("data-persona")) {
    await api("demo/persona", "POST", {
      role: data.admin ? "student" : "admin",
    });
    photoGeneration++;
    for (const url of pics.values()) URL.revokeObjectURL(url);
    pics.clear();
    await refresh();
    dashboard();
    return;
  }
  if (b.hasAttribute("data-report")) {
    start();
    return;
  }
  if (b.hasAttribute("data-dash") || b.hasAttribute("data-matches")) {
    await refresh();
    b.hasAttribute("data-dash") ? dashboard() : myMatches();
    return;
  }
  if (b.closest("#tabs")) {
    filter = b.textContent || "All items";
    draw();
    return;
  }
  const d = b.dataset;
  if (d.id || d.detail) {
    const r = reports().find((v) => v.id === (d.id || d.detail));
    if (r) detail(r);
    return;
  }
  if (d.claim) {
    await api("cases", "POST", { matchId: d.claim });
    await refresh();
    myMatches();
    return;
  }
  if (d.review) {
    const r = await api<{ evidence: string; answer: string }>(
      "cases/" + d.review + "/review",
    );
    show(
      "ADMIN REVIEW",
      "Compare evidence",
      "<p><b>Finder’s identifying detail</b><br>" +
        escapeHTML(
          r.evidence ||
            "None supplied. Request additional evidence before approving.",
        ) +
        "</p><p><b>Claimant’s answer</b><br>" +
        escapeHTML(r.answer) +
        '</p><button class="primary" data-action="approve" data-case="' +
        d.review +
        '">Approve handover</button> <button data-action="retry" data-case="' +
        d.review +
        '">Decline this answer</button>',
    );
    return;
  }
  if (d.action) {
    await api("cases/" + d.case + "/action", "POST", { action: d.action });
    await refresh();
    dashboard();
    return;
  }
  if (d.read) {
    await api("notifications/" + d.read, "PATCH");
    await refresh();
    dashboard();
    return;
  }
  if (d.toggle) {
    const row = mine().find((r) => r.id === d.toggle)!;
    await api("reports/" + d.toggle, "PATCH", { closed: !row.closed });
    await refresh();
    dashboard();
    return;
  }
  if (d.explain) {
    const out = await api<{ explanation: string; differences: string[] }>(
      "matches/" + d.explain + "/explanation",
      "POST",
    );
    show(
      "GEMINI ANALYSIS",
      "Match explanation",
      "<p>" +
        escapeHTML(out.explanation) +
        "</p><p>" +
        escapeHTML(out.differences.join(" · ")) +
        "</p><button data-matches>← My matches</button>",
    );
  }
}
function feedback(e: unknown) {
  if (modal.open) {
    const alert = document.createElement("p");
    alert.setAttribute("role", "alert");
    alert.textContent = message(e);
    content.append(alert);
  } else {
    const alert = document.createElement("span");
    alert.setAttribute("role", "alert");
    alert.textContent = message(e);
    $("#session [role=alert]")?.remove();
    $("#session").append(alert);
  }
}
document.addEventListener("click", async (e) => {
  const b = e.target instanceof Element ? e.target.closest("button") : null;
  if (
    !b ||
    (!b.matches(".close") &&
      !Object.keys(b.dataset).length &&
      !b.closest("#tabs"))
  )
    return;
  if (b.disabled) return;
  b.disabled = true;
  try {
    await handle(b);
  } catch (e) {
    feedback(e);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!(f instanceof HTMLFormElement) || !f.dataset.answer) return;
  e.preventDefault();
  const send = f.querySelector("button")!;
  send.disabled = true;
  try {
    await api("cases/" + f.dataset.answer + "/action", "POST", {
      action: "answer",
      answer: new FormData(f).get("answer"),
    });
    await refresh();
    myMatches();
  } catch (e) {
    feedback(e);
  } finally {
    send.disabled = false;
  }
});
$("#query").oninput = draw;
void boot();
