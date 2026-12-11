import { connection } from "next/server";
import { getOperator } from "@/lib/server/operator";
import DatenschutzClient from "./DatenschutzClient";

export default async function DatenschutzPage() {
    // Read the operator from the environment at request time, not at build time.
    await connection();
    return <DatenschutzClient operator={getOperator()} />;
}
