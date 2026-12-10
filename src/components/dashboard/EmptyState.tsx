import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
    icon: LucideIcon;
    title: string;
    text?: string;
    /** Usually the button that creates the first entry. */
    children?: React.ReactNode;
    className?: string;
}

/** Placeholder for a list without entries: says what belongs here and how to start. */
export default function EmptyState({ icon: Icon, title, text, children, className }: EmptyStateProps) {
    return (
        <div className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center whitespace-normal", className)}>
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <Icon className="size-6 text-muted-foreground" />
            </div>
            <div>
                <p className="font-semibold text-foreground">{title}</p>
                {text && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
            </div>
            {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
        </div>
    );
}
