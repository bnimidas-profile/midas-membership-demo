import { openStore } from "./storage.js?v=a836eeae6d5e";
import { trafficArchive } from "./model.js?v=a836eeae6d5e";

const recordId = "midas-traffic-light";
const recordKind = "traffic-light-report";
const monthKind = "traffic-light-month";
const access = document.querySelector("#traffic-access");
const save = document.querySelector("#saveShared");
const traffic = window.midasTraffic;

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
  const archive = trafficArchive(store.state.board);
  traffic.open(archive.snapshot, canEdit);
  access.hidden = true;
  if (!canEdit) {
    traffic.status(archive.snapshot ? "보고서를 조회할 수 있습니다." : "아직 저장된 보고서가 없습니다.");
    return;
  }
  if (archive.snapshot) archive.snapshot = traffic.snapshot();
  else traffic.status("기존 트래픽라이트 HTML 또는 엑셀을 불러와 주세요.");
  save.hidden = false;
  let draft = 0;
  let savedDraft = 0;
  let saving = false;
  const updateSave = () => {
    save.disabled = saving || (!archive.legacy && draft === savedDraft && !traffic.isPreview());
  };
  updateSave();
  document.addEventListener("traffic-preview-change", updateSave);
  document.addEventListener("traffic-report-change", () => {
    draft++;
    updateSave();
  });
  save.onclick = async () => {
    if (saving) return;
    try {
      if (!traffic.confirmPalmsPreview()) return;
      const currentDraft = draft;
      const snapshot = traffic.snapshot();
      const changes = archiveChanges(archive, snapshot);
      saving = true;
      updateSave();
      if (changes.length) await store.save(changes);
      archive.snapshot = snapshot;
      archive.archived = new Set(Object.keys(snapshot.reports));
      archive.legacy = false;
      savedDraft = currentDraft;
      traffic.status("위원 공용 보고서를 저장했습니다.");
    } catch (error) {
      traffic.status(error.message, true);
    } finally {
      saving = false;
      updateSave();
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
