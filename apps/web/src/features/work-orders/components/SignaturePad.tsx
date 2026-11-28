import { useRef, type PointerEvent } from "react";

import Button from "../../../components/ui/Button";

// Draws a signature and reports it as a PNG data URL ("" when cleared).
function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const position = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();

    return [
      ((event.clientX - box.left) / box.width) * canvas.width,
      ((event.clientY - box.top) / box.height) * canvas.height,
    ] as const;
  };

  return (
    <div className="ui-field">
      <canvas
        ref={canvasRef}
        className="ui-signature"
        width={420}
        height={140}
        aria-label="Customer signature area"
        onPointerDown={(event) => {
          const context = event.currentTarget.getContext("2d");
          if (!context) return;
          drawing.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          context.lineWidth = 2;
          context.lineCap = "round";
          context.beginPath();
          context.moveTo(...position(event));
        }}
        onPointerMove={(event) => {
          if (!drawing.current) return;
          const context = event.currentTarget.getContext("2d");
          context?.lineTo(...position(event));
          context?.stroke();
        }}
        onPointerUp={(event) => {
          drawing.current = false;
          onChange(event.currentTarget.toDataURL("image/png"));
        }}
      />
      <div className="ui-actions">
        <Button
          variant="secondary"
          onClick={() => {
            const canvas = canvasRef.current;
            canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
            onChange("");
          }}
        >
          Clear signature
        </Button>
      </div>
    </div>
  );
}

export default SignaturePad;
