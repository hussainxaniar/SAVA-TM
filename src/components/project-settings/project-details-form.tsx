"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ProjectIcon, PROJECT_ICON_COMPONENTS } from "@/components/project-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateProjectAction } from "@/server/actions/projects";
import { updateProjectSchema } from "@/server/actions/projects.schema";
import { PROJECT_COLORS } from "@/lib/project-colors";
import {
  PROJECT_ICON_KEYS,
  PROJECT_ICON_LABELS,
  projectIconKey,
} from "@/lib/project-icons";
import { cn } from "@/lib/utils";
import { ColorIconPicker } from "./color-icon-picker";

export type ProjectDetailsFormProps = {
  projectId: string;
  name: string;
  color: string;
  icon: string | null;
};

export function ProjectDetailsForm({ projectId, name, color, icon }: ProjectDetailsFormProps) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = updateProjectSchema.safeParse({
      projectId,
      name: value,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }
    setPending(true);
    setError(null);
    const res = await updateProjectAction(parsed.data);
    setPending(false);
    if (!res.ok) setError(res.error.message);
  }

  async function setColor(next: string) {
    const res = await updateProjectAction({ projectId, color: next });
    if (!res.ok) toast.error(res.error.message);
  }

  async function setIcon(key: string) {
    const res = await updateProjectAction({ projectId, icon: key });
    if (!res.ok) toast.error(res.error.message);
  }

  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold">Project</h2>
      <form onSubmit={onSubmit} className="space-y-2">
        <div className="flex items-center gap-2">
          <ColorIconPicker
            label="Project color and icon"
            triggerClassName="flex size-9 shrink-0 items-center justify-center rounded-lg border border-input hover:bg-pill data-[popup-open]:ring-2 data-[popup-open]:ring-ring data-[popup-open]:ring-offset-2 data-[popup-open]:ring-offset-background"
            trigger={<ProjectIcon icon={icon} color={color} className="size-5" />}
            colors={PROJECT_COLORS}
            color={color}
            onColorChange={(v) => void setColor(v)}
          >
            <div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-0.5">
              {PROJECT_ICON_KEYS.map((key) => {
                const Icon = PROJECT_ICON_COMPONENTS[key];
                const chosen = key === projectIconKey(icon);
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    aria-label={PROJECT_ICON_LABELS[key]}
                    title={PROJECT_ICON_LABELS[key]}
                    onClick={() => void setIcon(key)}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-md hover:bg-pill",
                      chosen && "bg-selected hover:bg-selected",
                    )}
                  >
                    <Icon className="size-[18px]" style={{ color }} />
                  </button>
                );
              })}
            </div>
          </ColorIconPicker>
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={80}
            aria-label="Project name"
            className="max-w-sm"
          />
          <Button
            type="submit"
            disabled={pending || value.trim() === name.trim()}
          >
            Save
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground">
          Click the icon to change the project&apos;s color and icon. It shows in the
          sidebar and in every breadcrumb.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}