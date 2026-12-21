// 撮影した写真を端末内でJPEGに変換する。小さい写真は拡大しない。
const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.9;

function readImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("写真を読み込めませんでした(対応していない形式かもしれません)"));
    image.src = url;
  });
}

export async function toJpeg(file) {
  const url = URL.createObjectURL(file);
  let image;
  try {
    image = await readImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("JPEGに変換できませんでした")),
      "image/jpeg",
      JPEG_QUALITY
    );
  });
}

export async function uploadPhoto({ blob, animal, mood }) {
  const body = new FormData();
  body.append("photo", blob, "photo.jpg");
  body.append("require_pc", "true");
  body.append("animal", animal);
  body.append("mood", mood || "");   // 空ならサーバーが動物のおすすめを使う

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let res, data;
  try {
    res = await fetch("/api/upload", { method: "POST", body, signal: controller.signal });
    data = await res.json().catch(() => null);
  } finally {
    clearTimeout(timer);
  }
  if (res.ok && data?.ok && data.photo_id) return data;

  const error = new Error(data?.detail || ("サーバーエラー (" + res.status + ")"));
  // 大画面が 前の子の 体験の とちゅう(2026年12月18日。サーバーの /api/upload が 409 code "busy")。写真は 残して 待ってもらう
  error.busy = res.status === 409 && data?.code === "busy";
  throw error;
}
