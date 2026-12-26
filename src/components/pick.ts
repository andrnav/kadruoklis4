import { importFiles } from "../lib/importer";

export function pickFiles() {
  const i = document.createElement("input");
  i.type = "file";
  i.multiple = true;
  i.accept = ".jpg,.jpeg,.png,.tif,.tiff,.heic,.heif,.pdf,image/jpeg,image/png,image/tiff,image/heic,application/pdf";
  i.onchange = () => i.files && importFiles(Array.from(i.files));
  i.click();
}

export function pickFolder() {
  const i = document.createElement("input");
  i.type = "file";
  (i as any).webkitdirectory = true;
  i.multiple = true;
  i.onchange = () => i.files && importFiles(Array.from(i.files));
  i.click();
}
