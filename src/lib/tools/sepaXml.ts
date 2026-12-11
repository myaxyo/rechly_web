/**
 * ISO 20022 SEPA XML Generator (ISO 20022 version 2019, as required by the
 * Deutsche Kreditwirtschaft since the November 2025 change):
 * - pain.001.001.09: SEPA Credit Transfer (Sammelüberweisung)
 * - pain.008.001.08: SEPA Direct Debit CORE (Sammellastschrift)
 * Output is checked against the official ISO 20022 XSDs (see tests).
 */

export interface SepaTransaction {
    id: string;
    recipientName: string;
    iban: string;
    bic?: string;
    amount: number;
    remittanceInfo: string; // Verwendungszweck
    mandateId?: string; // For pain.008
    mandateDate?: string; // YYYY-MM-DD
}

export interface SepaXmlInput {
    type: "pain.001" | "pain.008";
    initiatorName: string;
    senderIban: string;
    senderBic?: string;
    creditorId?: string; // Mandatory for pain.008 (e.g. DE98ZZZ09999999999)
    executionDate: string; // YYYY-MM-DD
    transactions: SepaTransaction[];
}

function escapeXml(unsafe: string): string {
    return unsafe
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function cleanIban(iban: string): string {
    return iban.replace(/\s/g, "").toUpperCase();
}

/** SEPA limits: names 70, remittance text 140 characters. */
const limit = (value: string, max: number) => escapeXml(value.trim().slice(0, max));

/** Financial institution: BICFI since the 2019 versions; DK convention without BIC. */
function finInstn(bic: string | undefined, indent: string): string {
    const clean = bic?.trim().toUpperCase();
    return clean
        ? `${indent}<BICFI>${escapeXml(clean)}</BICFI>`
        : `${indent}<Othr><Id>NOTPROVIDED</Id></Othr>`;
}

export function generateSepaXml(input: SepaXmlInput): { xml: string; controlSum: number; count: number; error: string | null } {
    const count = input.transactions.length;
    if (count === 0) {
        return { xml: "", controlSum: 0, count: 0, error: "Mindestens eine Transaktion ist erforderlich." };
    }

    const controlSum = Number(
        input.transactions.reduce((acc, tx) => acc + (tx.amount || 0), 0).toFixed(2)
    );

    const now = new Date();
    const timestamp = now.toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const msgId = `MSG-${timestamp}-${Math.floor(Math.random() * 1000)}`;
    const pmtInfId = `PMT-${timestamp}`;

    if (input.type === "pain.001") {
        // pain.001.001.09 (Credit Transfer / Überweisung)
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${escapeXml(msgId)}</MsgId>
      <CreDtTm>${now.toISOString()}</CreDtTm>
      <NbOfTxs>${count}</NbOfTxs>
      <CtrlSum>${controlSum.toFixed(2)}</CtrlSum>
      <InitgPty>
        <Nm>${limit(input.initiatorName, 70)}</Nm>
      </InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${escapeXml(pmtInfId)}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${count}</NbOfTxs>
      <CtrlSum>${controlSum.toFixed(2)}</CtrlSum>
      <PmtTpInf>
        <SvcLvl>
          <Cd>SEPA</Cd>
        </SvcLvl>
      </PmtTpInf>
      <ReqdExctnDt>
        <Dt>${input.executionDate}</Dt>
      </ReqdExctnDt>
      <Dbtr>
        <Nm>${limit(input.initiatorName, 70)}</Nm>
      </Dbtr>
      <DbtrAcct>
        <Id>
          <IBAN>${cleanIban(input.senderIban)}</IBAN>
        </Id>
      </DbtrAcct>
      <DbtrAgt>
        <FinInstnId>
${finInstn(input.senderBic, "          ")}
        </FinInstnId>
      </DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>
      ${input.transactions
          .map(
              (tx, idx) => `
      <CdtTrfTxInf>
        <PmtId>
          <EndToEndId>E2E-${timestamp}-${idx + 1}</EndToEndId>
        </PmtId>
        <Amt>
          <InstdAmt Ccy="EUR">${tx.amount.toFixed(2)}</InstdAmt>
        </Amt>
        <CdtrAgt>
          <FinInstnId>
${finInstn(tx.bic, "            ")}
          </FinInstnId>
        </CdtrAgt>
        <Cdtr>
          <Nm>${limit(tx.recipientName, 70)}</Nm>
        </Cdtr>
        <CdtrAcct>
          <Id>
            <IBAN>${cleanIban(tx.iban)}</IBAN>
          </Id>
        </CdtrAcct>
        <RmtInf>
          <Ustrd>${limit(tx.remittanceInfo, 140)}</Ustrd>
        </RmtInf>
      </CdtTrfTxInf>`
          )
          .join("")}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>`;

        return { xml, controlSum, count, error: null };
    } else {
        // pain.008.001.08 (Direct Debit CORE / Lastschrift)
        const creditorId = input.creditorId?.trim().toUpperCase() || "DE98ZZZ09999999999";
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrDrctDbtInitn>
    <GrpHdr>
      <MsgId>${escapeXml(msgId)}</MsgId>
      <CreDtTm>${now.toISOString()}</CreDtTm>
      <NbOfTxs>${count}</NbOfTxs>
      <CtrlSum>${controlSum.toFixed(2)}</CtrlSum>
      <InitgPty>
        <Nm>${limit(input.initiatorName, 70)}</Nm>
      </InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${escapeXml(pmtInfId)}</PmtInfId>
      <PmtMtd>DD</PmtMtd>
      <NbOfTxs>${count}</NbOfTxs>
      <CtrlSum>${controlSum.toFixed(2)}</CtrlSum>
      <PmtTpInf>
        <SvcLvl>
          <Cd>SEPA</Cd>
        </SvcLvl>
        <LclInstrm>
          <Cd>CORE</Cd>
        </LclInstrm>
        <SeqTp>RCUR</SeqTp>
      </PmtTpInf>
      <ReqdColltnDt>${input.executionDate}</ReqdColltnDt>
      <Cdtr>
        <Nm>${limit(input.initiatorName, 70)}</Nm>
      </Cdtr>
      <CdtrAcct>
        <Id>
          <IBAN>${cleanIban(input.senderIban)}</IBAN>
        </Id>
      </CdtrAcct>
      <CdtrAgt>
        <FinInstnId>
${finInstn(input.senderBic, "          ")}
        </FinInstnId>
      </CdtrAgt>
      <ChrgBr>SLEV</ChrgBr>
      <CdtrSchmeId>
        <Id>
          <PrvtId>
            <Othr>
              <Id>${escapeXml(creditorId)}</Id>
              <SchmeNm>
                <Prtry>SEPA</Prtry>
              </SchmeNm>
            </Othr>
          </PrvtId>
        </Id>
      </CdtrSchmeId>
      ${input.transactions
          .map(
              (tx, idx) => `
      <DrctDbtTxInf>
        <PmtId>
          <EndToEndId>E2E-${timestamp}-${idx + 1}</EndToEndId>
        </PmtId>
        <InstdAmt Ccy="EUR">${tx.amount.toFixed(2)}</InstdAmt>
        <DrctDbtTx>
          <MndtRltdInf>
            <MndtId>${limit(tx.mandateId || `MANDAT-${idx + 1}`, 35)}</MndtId>
            <DtOfSgntr>${tx.mandateDate || input.executionDate}</DtOfSgntr>
          </MndtRltdInf>
        </DrctDbtTx>
        <DbtrAgt>
          <FinInstnId>
${finInstn(tx.bic, "            ")}
          </FinInstnId>
        </DbtrAgt>
        <Dbtr>
          <Nm>${limit(tx.recipientName, 70)}</Nm>
        </Dbtr>
        <DbtrAcct>
          <Id>
            <IBAN>${cleanIban(tx.iban)}</IBAN>
          </Id>
        </DbtrAcct>
        <RmtInf>
          <Ustrd>${limit(tx.remittanceInfo, 140)}</Ustrd>
        </RmtInf>
      </DrctDbtTxInf>`
          )
          .join("")}
    </PmtInf>
  </CstmrDrctDbtInitn>
</Document>`;

        return { xml, controlSum, count, error: null };
    }
}
