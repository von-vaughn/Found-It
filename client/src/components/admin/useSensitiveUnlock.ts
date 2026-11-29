import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { logImportantDetailsView } from "@/lib/auditLog";

export interface SensitiveViewTarget {
  entityType: "item" | "claim" | "return";
  entityId: string;
  itemTitle?: string;
}

/**
 * Manages one-click reveal of Important Details for staff/admin and records
 * every reveal in the admin Audit Logs without requiring a password prompt.
 */
export function useSensitiveUnlock() {
  const queryClient = useQueryClient();
  const [unlockedKeys, setUnlockedKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const loggedKeysRef = useRef<Set<string>>(new Set());

  const keyFor = (entityType: SensitiveViewTarget["entityType"], entityId: string) =>
    `${entityType}:${entityId}`;

  const isUnlocked = useCallback(
    (entityType: SensitiveViewTarget["entityType"], entityId: string) =>
      unlockedKeys.has(keyFor(entityType, entityId)),
    [unlockedKeys],
  );

  const reveal = useCallback(
    (target: SensitiveViewTarget) => {
      const key = keyFor(target.entityType, target.entityId);
      setUnlockedKeys((current) => {
        if (current.has(key)) return current;
        const next = new Set(current);
        next.add(key);
        return next;
      });

      if (!loggedKeysRef.current.has(key)) {
        loggedKeysRef.current.add(key);
        void logImportantDetailsView(target)
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
          })
          .catch(() => {
            // Allow retry if the audit request failed momentarily.
            loggedKeysRef.current.delete(key);
          });
      }
    },
    [queryClient],
  );

  return { isUnlocked, reveal };
}
