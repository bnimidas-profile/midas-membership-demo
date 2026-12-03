import { openStore } from "./storage.js?v=9e89f8dc7185";

const recordId = "midas-traffic-light";
const recordKind = "traffic-light-report";
const access = document.querySelector("#traffic-access");
const save = document.querySelector("#saveShared");
const traffic = window.midasTraffic;

async function start() {
  const store = await openStore();
  if (store.demo || !store.state) {
    access.textContent =
      "트래픽라이트 계산기는 운영판에 로그인한 위원이 사용할 수 있습니다.";
    return;
  }
  const record = store.state.board.find(
    (row) => row.id === recordId && row.kind === recordKind && !row.deleted,
  );
  traffic.open(record?.snapshot);
  access.hidden = true;
  save.hidden = false;
  if (!record)
    traffic.status("처음에는 기존 트래픽라이트 HTML을 불러와 주세요.");
  let draft = 0;
  document.addEventListener("traffic-report-change", () => {
    draft++;
    save.disabled = false;
  });
  save.onclick = async () => {
    const savedDraft = draft;
    save.disabled = true;
    try {
      await store.save([
        {
          table: "board",
          row: {
            id: recordId,
            kind: recordKind,
            name: "트래픽라이트 보고서",
            snapshot: traffic.snapshot(),
          },
        },
      ]);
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
    access.textContent =
      "계산기를 열 수 없습니다. 업무보드에서 로그인 상태를 확인해 주세요.";
  });
}
