import { t } from './i18n';
type Point = { x: number; y: number };
type Stroke = { color: string; width: number; points: Point[] };

export async function screenshotEditor(source: string, initialColor: string) {
  const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
  const color = document.querySelector<HTMLInputElement>('#color')!;
  const width = document.querySelector<HTMLInputElement>('#width')!;
  const undo = document.querySelector<HTMLButtonElement>('#undo')!;
  const image = new Image();
  image.src = source;
  await image.decode();
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('The screenshot editor is unavailable.'));
  context.drawImage(image, 0, 0);
  context.lineCap = context.lineJoin = 'round';
  color.value = initialColor;
  document.getElementById('markup')!.hidden = false;
  const strokes: Stroke[] = [];
  let pointer: number | undefined;

  function point(event: PointerEvent): Point {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height };
  }

  function draw(stroke: Stroke, start: Point, end: Point) {
    context!.lineWidth = stroke.width;
    context!.strokeStyle = context!.fillStyle = stroke.color;
    context!.beginPath();
    if (end === start) {
      context!.arc(start.x, start.y, stroke.width / 2, 0, Math.PI * 2);
      context!.fill();
    } else {
      context!.moveTo(start.x, start.y);
      context!.lineTo(end.x, end.y);
      context!.stroke();
    }
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointer !== undefined) return;
    canvas.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    const start = point(event);
    const stroke = { color: color.value, width: width.valueAsNumber, points: [start] };
    strokes.push(stroke);
    draw(stroke, start, start);
    undo.disabled = true;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer !== event.pointerId) return;
    const stroke = strokes.at(-1)!;
    const end = point(event);
    draw(stroke, stroke.points.at(-1)!, end);
    stroke.points.push(end);
  });
  canvas.addEventListener('lostpointercapture', () => {
    pointer = undefined;
    undo.disabled = !strokes.length;
  });
  undo.addEventListener('click', () => {
    strokes.pop();
    undo.disabled = !strokes.length;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    for (const stroke of strokes) {
      stroke.points.forEach((end, index) => draw(stroke, stroke.points[index - 1] ?? end, end));
    }
  });

  return () => new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t('Could not create the screenshot file.'))), 'image/png');
  });
}
