import { useEffect, useRef, useState } from "react";
import type { AdminReport } from "@/components/admin/types";

export function useSelectedReport() {
  const [selectedReport, setSelectedReport] = useState<AdminReport | null>(
    null,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);

  const selectedId = selectedReport?.id ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (selectedId && dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) dialog.close();
    };
  }, [selectedId]);

  return { selectedReport, setSelectedReport, dialogRef };
}
