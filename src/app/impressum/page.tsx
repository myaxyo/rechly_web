import { connection } from "next/server";
import { getOperator } from "@/lib/server/operator";
import ImpressumClient from "./ImpressumClient";

export default async function ImpressumPage() {
    // Read the operator from the environment at request time, not at build time.
    await connection();
    return <ImpressumClient operator={getOperator()} />;
}
