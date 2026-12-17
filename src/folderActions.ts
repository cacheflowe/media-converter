// The folder workspace's "Work on it" card: Edit the previewed file, batch
// convert the selected files, or join selected videos. It only decides what
// is possible and says so; what happens is up to the callbacks.
import { organizerMediaKind } from "./fileOrganizer";
import type { ToolkitRoot } from "./toolkitCore";

type Handle = FileSystemFileHandle;

export type FolderActionsOptions = {
  root: ToolkitRoot;
  onEdit: (file: Handle) => void;
  onBatch: (files: Handle[]) => void;
  onJoin: (files: Handle[]) => void;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Which batch a set of files opens as: the same order the app uses for several dropped files. */
export function batchPlan(files: Handle[]) {
  const of = (kind: string) => files.filter((file) => organizerMediaKind(file.name) === kind);
  const videos = of("video");
  const images = of("image");
  const audio = of("audio");
  if (videos.length >= 2) return { files: videos, label: plural(videos.length, "video", "videos"), skipped: files.length - videos.length };
  if (images.length >= 2) return { files: images, label: plural(images.length, "image", "images"), skipped: files.length - images.length };
  if (audio.length >= 2) return { files: audio, label: plural(audio.length, "audio file", "audio files"), skipped: files.length - audio.length };
  return null;
}

export function createFolderActions(opts: FolderActionsOptions) {
  const get = <T extends HTMLElement>(id: string) => opts.root.getElementById(id) as T;
  const edit = get<HTMLButtonElement>("folder-edit");
  const batch = get<HTMLButtonElement>("folder-batch");
  const join = get<HTMLButtonElement>("folder-join");
  const hint = get<HTMLElement>("folder-actions-hint");
  const defaultHint = hint.textContent ?? "";

  let current: Handle | null = null;
  let selection: Handle[] = [];

  edit.addEventListener("click", () => current && opts.onEdit(current));
  batch.addEventListener("click", () => {
    const plan = batchPlan(selection);
    if (plan) opts.onBatch(plan.files);
  });
  join.addEventListener("click", () => {
    const videos = selection.filter((file) => organizerMediaKind(file.name) === "video");
    if (videos.length >= 2) opts.onJoin(videos);
  });

  return {
    /** The previewed file and the selected files changed. */
    update(nextCurrent: Handle | null, nextSelection: Handle[], busy = false) {
      current = nextCurrent;
      selection = nextSelection;
      const editable = !!current && organizerMediaKind(current.name) !== "file";
      edit.disabled = busy || !editable;
      edit.textContent = editable ? `Edit ${current!.name}` : "Edit";
      const plan = batchPlan(selection);
      batch.disabled = busy || !plan;
      batch.textContent = plan ? `Batch convert ${plan.label}` : "Batch convert";
      const videos = selection.filter((file) => organizerMediaKind(file.name) === "video").length;
      join.disabled = busy || videos < 2;
      join.textContent = videos >= 2 ? `Join ${videos} videos` : "Join videos";
      hint.textContent = plan?.skipped
        ? `${plan.skipped} selected ${plan.skipped === 1 ? "file isn't" : "files aren't"} the same type and won't be in the batch.`
        : defaultHint;
    },
  };
}

export type FolderActions = ReturnType<typeof createFolderActions>;
