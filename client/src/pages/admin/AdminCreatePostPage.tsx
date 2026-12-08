import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { UnsavedChangesDialog } from "@/components/UnsavedChangesGuard";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { CreatePostForm } from "@/components/school_user/CreatePostForm";
import { paths } from "@/routes/paths";
import { AdminLayout } from "./AdminLayout";

export function AdminCreatePostPage() {
  const navigate = useNavigate();
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const { blocker, allowNextNavigation } =
    useUnsavedChangesGuard(hasUnsavedChanges);

  return (
    <AdminLayout activeSection="post">
      <CreatePostForm
        active
        onAddItem={() => {}}
        onSubmitted={() => {
          allowNextNavigation();
          setHasUnsavedChanges(false);
          navigate(paths.adminItems);
        }}
        onDirtyChange={setHasUnsavedChanges}
        initialType="lost"
        postedAsStaff
      />
      <UnsavedChangesDialog blocker={blocker} />
    </AdminLayout>
  );
}
