"use client";

// Al cambiar el mes se recalcula solo, para que las cifras en pantalla siempre sean las del mes elegido.
export default function CampoMes({ valor, className }: { valor: string; className: string }) {
  return (
    <input
      key={valor}
      type="month"
      name="mes"
      defaultValue={valor}
      className={className}
      onChange={(e) => {
        if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
