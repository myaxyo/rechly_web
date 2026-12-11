"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bot, Plug } from "lucide-react";
import AiAssistantSettings from "@/components/dashboard/AiAssistantSettings";
import HelpLink from "@/components/dashboard/HelpLink";
import AiConnectionsTab from "@/components/mcp/AiConnectionsTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/contexts/LanguageContext";
import { resolveAiPageTab, type AiPageTab } from "@/lib/dashboardRoutes";
import { isMcpEnabled } from "@/lib/features";

function AiPageContent() {
    const { t } = useLanguage();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const mcpEnabled = isMcpEnabled();
    const activeTab = resolveAiPageTab(searchParams.get("tab"), mcpEnabled);

    const selectTab = (tab: string) => {
        router.replace(`${pathname}?tab=${tab as AiPageTab}`, { scroll: false });
    };

    return (
        <div className="flex flex-col gap-4">
            <div>
                <p className="max-w-3xl text-sm text-muted-foreground">{t("aiPage.intro")}</p>
                <HelpLink href="/hilfe/ki-assistenten-verbinden" label="KI-Assistenten verbinden" />
            </div>

            {mcpEnabled ? (
                <Tabs value={activeTab} onValueChange={selectTab}>
                    <TabsList className="h-auto! max-w-full flex-wrap justify-start *:flex-none">
                        <TabsTrigger value="connections"><Plug />{t("aiPage.connectionsTab")}</TabsTrigger>
                        <TabsTrigger value="assistant"><Bot />{t("aiPage.assistantTab")}</TabsTrigger>
                    </TabsList>
                    <TabsContent value="connections">
                        <AiConnectionsTab />
                    </TabsContent>
                    <TabsContent value="assistant">
                        <AiAssistantSettings />
                    </TabsContent>
                </Tabs>
            ) : (
                <AiAssistantSettings />
            )}
        </div>
    );
}

export default function AiPage() {
    return (
        <Suspense fallback={null}>
            <AiPageContent />
        </Suspense>
    );
}
