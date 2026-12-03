import { openStore } from "./storage.js?v=e807b8abc278";

const recordId = "midas-traffic-light";
const recordKind = "traffic-light-report";
const monthKind = "traffic-light-month";
const access = document.querySelector("#traffic-access");
const save = document.querySelector("#saveShared");
const traffic = window.midasTraffic;

function archiveFrom(board) {
  const settings = board.find(
    (row) => row.id === recordId && row.kind === recordKind && !row.deleted,
  )?.snapshot;
  const months = Object.fromEntries(
    board.filter((row) => row.kind === monthKind && !row.deleted)
      .map((row) => [row.month, row.report]),
  );
  const reports = { ...settings?.reports, ...months };
  return {
    snapshot: Object.keys(reports).length ? { ...settings, reports } : undefined,
    archived: new Set(Object.keys(months)),
    legacy: Boolean(settings?.reports),
  };
}
const settingsFrom = ({ selected, order, excluded }) => ({ selected, order, excluded });
function archiveChanges(archive, snapshot) {
  const changes = Object.entries(snapshot.reports)
    .filter(([month, report]) => !archive.archived.has(month) ||
      JSON.stringify(archive.snapshot?.reports[month]) !== JSON.stringify(report))
    .map(([month, report]) => ({
      table: "board",
      row: { id: recordId + "-" + month, kind: monthKind,
        name: month + " 트래픽라이트 보고서", month, report },
    }));
  const settings = settingsFrom(snapshot);
  if (archive.legacy || !archive.snapshot ||
    JSON.stringify(settingsFrom(archive.snapshot)) !== JSON.stringify(settings)) {
    changes.push({
      table: "board",
      row: { id: recordId, kind: recordKind, name: "트래픽라이트 보고서", snapshot: settings },
    });
  }
  return changes;
}

async function start() {
  const store = await openStore();
  if (store.demo || !store.state) {
    access.textContent = "트래픽라이트 계산기는 운영판에 로그인한 위원이 사용할 수 있습니다.";
    return;
  }
  const canEdit = store.role === "admin";
  const archive = archiveFrom(store.state.board);
  traffic.open(archive.snapshot, canEdit);
  access.hidden = true;
  if (!canEdit) {
    traffic.status(archive.snapshot ? "보고서를 조회할 수 있습니다." : "아직 저장된 보고서가 없습니다.");
    return;
  }
  if (archive.snapshot) archive.snapshot = traffic.snapshot();
  else traffic.status("처음에는 기존 트래픽라이트 HTML을 불러와 주세요.");
  save.hidden = false;
  save.disabled = !archive.legacy;
  let draft = 0;
  document.addEventListener("traffic-report-change", () => {
    draft++;
    save.disabled = false;
  });
  save.onclick = async () => {
    const savedDraft = draft;
    save.disabled = true;
    try {
      const snapshot = traffic.snapshot();
      const changes = archiveChanges(archive, snapshot);
      if (changes.length) await store.save(changes);
      archive.snapshot = snapshot;
      archive.archived = new Set(Object.keys(snapshot.reports));
      archive.legacy = false;
      traffic.status("위원 공용 보고서를 저장했습니다.");
      save.disabled = savedDraft === draft;
    } catch (error) {
      traffic.status(error.message, true);
      save.disabled = false;
    }
  };
}
if (window.parent === window) {
  location.replace("./#traffic");
} else {
  document.documentElement.classList.add("traffic-embedded");
  start().catch(() => {
    access.textContent = "계산기를 열 수 없습니다. 업무보드에서 로그인 상태를 확인해 주세요.";
  });
}
