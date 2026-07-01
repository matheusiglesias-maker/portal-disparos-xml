import axios from "axios";
import fs from "fs/promises";
import path from "path";
import { ConfidentialClientApplication } from "@azure/msal-node";

const graphEndpoint = "https://graph.microsoft.com/v1.0";

const msalClient = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.TENANT_ID}`,
    clientSecret: process.env.CLIENT_SECRET,
  },
});

async function getAccessToken() {
  const result = await msalClient.acquireTokenByClientCredential({
    scopes: ["https://graph.microsoft.com/.default"],
  });
  if (!result?.accessToken) throw new Error("Não foi possível obter token do Microsoft Graph.");
  return result.accessToken;
}

export async function sendXmlMail({ filePath, fileName, recipient, subject, body }) {
  const token = await getAccessToken();
  const fileBuffer = await fs.readFile(filePath);
  const contentBytes = fileBuffer.toString("base64");

  const payload = {
    message: {
      subject,
      body: {
        contentType: "Text",
        content: body,
      },
      toRecipients: [
        {
          emailAddress: {
            address: recipient,
          },
        },
      ],
      attachments: [
        {
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: path.basename(fileName),
          contentType: "application/xml",
          contentBytes,
        },
      ],
    },
    saveToSentItems: String(process.env.SAVE_TO_SENT_ITEMS || "true").toLowerCase() === "true",
  };

  await axios.post(`${graphEndpoint}/users/${encodeURIComponent(process.env.SENDER_EMAIL)}/sendMail`, payload, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
}
