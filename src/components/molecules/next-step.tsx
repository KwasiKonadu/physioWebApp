// "Continue to the next step" banner — links one stage of care to the next
// (assessment → treatment plan → therapy sessions → progress review → discharge).
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";

export interface NextStepAction { label: string; onClick: () => void; icon?: string }

export function NextStep({ title, description, primary, secondary }: {
  title: string; description?: string; primary: NextStepAction; secondary?: NextStepAction;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-navy-200 bg-navy-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <AtomIcon name="ArrowRightCircle" className="mt-0.5 h-5 w-5 shrink-0 text-navy-800" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy-900">{title}</p>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {secondary ? (
          <Button size="sm" variant="outline" onClick={secondary.onClick}>
            {secondary.icon ? <AtomIcon name={secondary.icon} className="h-4 w-4" /> : null}{secondary.label}
          </Button>
        ) : null}
        <Button size="sm" className="bg-navy-800 text-white hover:bg-navy-900" onClick={primary.onClick}>
          {primary.label}<AtomIcon name="ArrowRight" className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
