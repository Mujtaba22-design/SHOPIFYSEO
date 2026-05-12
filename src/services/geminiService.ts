import { GoogleGenerativeAI } from "@google/generative-ai";

let _genAI: GoogleGenerativeAI | null = null;

function getGenAI() {
  if (!_genAI) {
    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not defined. Please add it to your secrets.");
    }
    _genAI = new GoogleGenerativeAI(apiKey);
  }
  return _genAI;
}

export interface AuditData {
// ... existing code ...
  leadId: string;
  technicalScore: number;
  contentScore: number;
  overallScore: number;
  issues: {
    missingMetaTitles: boolean;
    missingH1: boolean;
    pageSpeed: string;
    schemaDetected: boolean;
    thinContent: boolean;
    imageAltMissing: boolean;
    brokenLinks: boolean;
    canonicalIssues: boolean;
  };
  outreachHooks: string[];
  personalizedEmail: string;
  subjectLines: string[];
  loomTalkingPoints: string[];
  generatedAt: Date;
}

export interface Lead {
  id?: string;
  url: string;
  email: string;
  niche: string;
  country: string;
  isShopify: boolean;
  status: 'New' | 'Audited' | 'Contacted' | 'Replied' | 'Interested' | 'Closed';
  createdAt: Date;
  updatedAt: Date;
  seoScore?: number;
  audit?: AuditData;
}

export async function generateLeads(niche: string, limit: number = 5, country: string = "USA"): Promise<Lead[]> {
  const model = getGenAI().getGenerativeModel({ model: "gemini-2.0-flash" });

  const prompt = `
    Generate a list of ${limit} REAL or highly realistic Shopify stores for the niche: "${niche}" based in "${country}".
    For each store, provide:
    1. A valid-looking URL focused on the ${country} market.
    2. A plausible business email (e.g. hello@store.com, contact@store.com).
    3. Confirmation that it's a Shopify store (always True).
    4. Initial SEO score (0-100).

    Return ONLY a JSON array of objects with these keys: 
    "url", "email", "isShopify", "seoScore"
  `;

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const jsonMatch = text.match(/\[.*\]/s);
    if (jsonMatch) {
      const basicLeads = JSON.parse(jsonMatch[0]);
      return basicLeads.map((l: any) => ({
        ...l,
        niche,
        country,
        status: 'New' as const,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
    }
    throw new Error("Failed to parse leads from AI");
  } catch (error) {
    console.error("Error generating leads:", error);
    return [
      {
        url: `https://example-${niche.toLowerCase().replace(/\s+/g, '-')}.com`,
        email: `info@example-${niche.toLowerCase().replace(/\s+/g, '-')}.com`,
        niche,
        country,
        isShopify: true,
        status: 'New',
        createdAt: new Date(),
        updatedAt: new Date(),
        seoScore: 45
      }
    ];
  }
}

export async function runFullAudit(lead: Lead): Promise<AuditData> {
  const model = getGenAI().getGenerativeModel({ model: "gemini-2.0-flash" });

  const prompt = `
    Perform a deep SEO audit for the Shopify store: ${lead.url}.
    The niche is ${lead.niche}. 
    Analyze technical SEO, content gaps, and outreach opportunities.

    Provide the following audit data in JSON format:
    {
      "technicalScore": 0-100,
      "contentScore": 0-100,
      "overallScore": 0-100,
      "issues": {
        "missingMetaTitles": boolean,
        "missingH1": boolean,
        "pageSpeed": "Fast" | "Medium" | "Slow",
        "schemaDetected": boolean,
        "thinContent": boolean,
        "imageAltMissing": boolean,
        "brokenLinks": boolean,
        "canonicalIssues": boolean
      },
      "outreachHooks": ["hook1", "hook2"],
      "personalizedEmail": "Full cold email template",
      "subjectLines": ["subject1", "subject2"],
      "loomTalkingPoints": ["point1", "point2"]
    }
  `;

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const jsonMatch = text.match(/\{.*\}/s);
    if (jsonMatch) {
      const data = JSON.parse(jsonMatch[0]);
      return {
        ...data,
        leadId: lead.id,
        generatedAt: new Date()
      };
    }
    throw new Error("Failed to parse audit from AI");
  } catch (error) {
    console.error("Audit error:", error);
    throw error;
  }
}
