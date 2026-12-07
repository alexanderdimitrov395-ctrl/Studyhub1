"use client";

import { Download, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Combobox } from "@/components/combobox";
import { LanguagePicker } from "@/components/language-picker";
import { ThemePicker } from "@/components/theme-toggle";
import { Button, Card, Dialog, Field, Input, Select } from "@/components/ui";
import { useStudy } from "@/components/study";
import { useWorkspace } from "@/components/workspace";
import { EXPLANATION_LEVELS, getCountries, getSystem, LANGUAGES } from "@/config/education";
import { PLANS } from "@/config/plans";
import { findStage } from "@/lib/academic";
import type { ExplanationLevel, Profile } from "@/lib/types";
import { useLanguage, useT } from "@/lib/i18n";

export default function SettingsPage() {
  const tr = useT();
  const { session, workspace, updateProfile, deleteAccount } = useWorkspace();
  const { outputs } = useStudy();
  const { language: ui } = useLanguage();
  const [form, setForm] = useState<Profile>(workspace.profile!);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const countries = useMemo(() => getCountries(ui).map((c) => ({ value: c.code, label: c.name })), [ui]);
  const system = getSystem(form.country);
  const stage = findStage(form.country, form);
  const stageKey = `${stage.type}|${stage.label}`;
  const higherEd = Boolean(stage.higherEd);
  const dirty = JSON.stringify(form) !== JSON.stringify(workspace.profile);
  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => setForm((f) => ({ ...f, [key]: value }));
  const plan = PLANS[0];

  function changeCountry(code: string) {
    const first = getSystem(code).stages[0];
    setForm((f) => ({ ...f, country: code, educationType: first.type, educationTypeLabel: first.label }));
  }

  function changeStage(key: string) {
    const next = system.stages.find((s) => `${s.type}|${s.label}` === key);
    if (next) setForm((f) => ({ ...f, educationType: next.type, educationTypeLabel: next.type === "other" ? "" : next.label }));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.displayName.trim() || !form.institution.trim() || !form.level.trim()) {
      setError("Name, school and level can't be empty.");
      return;
    }
    if (form.educationType === "other" && !form.educationTypeLabel.trim()) {
      setError("Describe your type of education.");
      return;
    }
    setError("");
    setSaving(true);
    await updateProfile(form);
    setSaving(false);
  }

  function exportData() {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { email: session.email },
      ...workspace,
      aiNotes: outputs,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "studyspace-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function confirmDelete() {
    setDeleting(true);
    const ok = await deleteAccount();
    if (!ok) setDeleting(false);
  }

  return (
    <div className="mx-auto max-w-[720px] animate-fade">
      <h1 className="text-[28px] font-semibold">{tr("Settings")}</h1>

      <form onSubmit={save} noValidate>
        <Card className="mt-6 p-6 sm:p-7">
          <h2 className="text-lg font-semibold">{tr("Education profile")}</h2>
          <p className="mt-1 text-sm text-muted">{tr("Changes apply from now on. Existing folders are kept as they are.")}</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <Field label={tr("First name")}>
              {(f) => <Input {...f} value={form.displayName} onChange={(e) => set("displayName", e.target.value)} />}
            </Field>
            <Field label={tr("Country")}>{(f) => <Combobox {...f} options={countries} value={form.country} onChange={changeCountry} />}</Field>
            <Field label={tr("Type of education")}>
              {(f) => (
                <Select {...f} value={stageKey} onChange={(e) => changeStage(e.target.value)}>
                  {system.stages.map((s) => (
                    <option key={`${s.type}|${s.label}`} value={`${s.type}|${s.label}`}>
                      {tr(s.label)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {form.educationType === "other" ? (
              <Field label={tr("What is it called?")}>
                {(f) => <Input {...f} value={form.educationTypeLabel} onChange={(e) => set("educationTypeLabel", e.target.value)} />}
              </Field>
            ) : (
              <Field label={higherEd ? tr("University or college") : tr("School")}>
                {(f) => <Input {...f} value={form.institution} onChange={(e) => set("institution", e.target.value)} />}
              </Field>
            )}
            {form.educationType === "other" && (
              <Field label={tr("Institution")}>
                {(f) => <Input {...f} value={form.institution} onChange={(e) => set("institution", e.target.value)} />}
              </Field>
            )}
            <Field label={tr("Level")} hint={stage.levels.length ? tr("For example: {examples}.", { examples: stage.levels.slice(0, 3).join(", ") }) : undefined}>
              {(f) => <Input {...f} value={form.level} onChange={(e) => set("level", e.target.value)} />}
            </Field>
            <Field label={tr("Current term")}>
              {(f) => <Input {...f} value={form.currentTerm} onChange={(e) => set("currentTerm", e.target.value)} />}
            </Field>
            {higherEd ? (
              <>
                <Field label={tr("Degree")} optional>
                  {(f) => <Input {...f} value={form.degree} onChange={(e) => set("degree", e.target.value)} />}
                </Field>
                <Field label={tr("Major")} optional>
                  {(f) => <Input {...f} value={form.major} onChange={(e) => set("major", e.target.value)} />}
                </Field>
                <Field label={tr("Faculty")} optional>
                  {(f) => <Input {...f} value={form.faculty} onChange={(e) => set("faculty", e.target.value)} />}
                </Field>
              </>
            ) : (
              <>
                <Field label={tr("Class")} optional>
                  {(f) => <Input {...f} value={form.classLabel} onChange={(e) => set("classLabel", e.target.value)} />}
                </Field>
                <Field label={tr("Curriculum or system")} optional>
                  {(f) => <Input {...f} value={form.educationSystem} onChange={(e) => set("educationSystem", e.target.value)} />}
                </Field>
              </>
            )}
          </div>

          <h3 className="mt-8 font-semibold">{tr("Explanations")}</h3>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Field label={tr("Language for notes and explanations")}>
              {(f) => (
                <Select {...f} value={form.language} onChange={(e) => set("language", e.target.value)}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={tr("Level of explanation")} hint={tr(EXPLANATION_LEVELS.find((l) => l.id === form.explanationLevel)?.description ?? "")}>
              {(f) => (
                <Select {...f} value={form.explanationLevel} onChange={(e) => set("explanationLevel", e.target.value as ExplanationLevel)}>
                  {EXPLANATION_LEVELS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {tr(l.name)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          {error && (
            <p role="alert" className="mt-5 rounded-[10px] bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
              {tr(error)}
            </p>
          )}
          <div className="mt-7 flex items-center justify-end gap-3">
            {dirty && <span className="text-sm text-muted">{tr("Unsaved changes")}</span>}
            <Button type="submit" loading={saving} disabled={!dirty}>
              {tr("Save changes")}
            </Button>
          </div>
        </Card>
      </form>

      <Card className="mt-6 p-6 sm:p-7">
        <h2 className="text-lg font-semibold">{tr("Appearance")}</h2>
        <p className="mb-4 mt-1 text-sm text-muted">{tr("System follows your device setting.")}</p>
        <ThemePicker />
        <div className="mt-6 max-w-xs">
          <Field label={tr("Language")} hint={tr("The language of buttons, menus and messages.")}>{(f) => <LanguagePicker id={f.id} />}</Field>
        </div>
      </Card>

      <Card className="mt-6 p-6 sm:p-7">
        <h2 className="text-lg font-semibold">{tr("Plan")}</h2>
        <p className="mt-1 text-sm text-muted">
          {tr("You're on the {plan} plan. Paid plans open after early access; nothing is charged today.", { plan: plan.name })}
        </p>
      </Card>

      <Card className="mt-6 p-6 sm:p-7">
        <h2 className="text-lg font-semibold">{tr("Your data")}</h2>
        <p className="mt-1 text-sm text-muted">{tr("Signed in as {email}.", { email: session.email })}</p>
        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">{tr("Export everything")}</p>
            <p className="text-sm text-muted">{tr("Downloads your profile, subjects, deadlines and document list as a JSON file. Original files are downloaded from each document.")}</p>
          </div>
          <Button variant="secondary" onClick={exportData} className="shrink-0">
            <Download className="size-4" aria-hidden />
            {tr("Export data")}
          </Button>
        </div>
        <div className="mt-5 flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">{tr("Delete account")}</p>
            <p className="text-sm text-muted">{tr("Removes your account and everything in it. This can't be undone.")}</p>
          </div>
          <Button variant="secondary" onClick={() => setDeleteOpen(true)} className="shrink-0 text-danger">
            <Trash2 className="size-4" aria-hidden />
            {tr("Delete account")}
          </Button>
        </div>
      </Card>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={tr("Delete your account?")}
        description={tr("Your profile, subjects, deadlines and every uploaded file are permanently removed. Export first if you want a copy.")}
      >
        <Field label={tr("Type DELETE to confirm")}>
          {(f) => <Input {...f} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />}
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
            {tr("Cancel")}
          </Button>
          <Button variant="danger" disabled={confirmText !== "DELETE"} loading={deleting} onClick={confirmDelete}>
            {tr("Delete account")}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
