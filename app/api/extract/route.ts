import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("image") as File;

    if (!file) {
      return NextResponse.json({ error: "No image" }, { status: 400 });
    }

    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");

    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY!,
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: "Extract this timetable. Return JSON: {\"timetable\":[{\"day\":\"Monday\",\"start\":\"09:00\",\"end\":\"10:00\",\"subject\":\"DS\",\"room\":\"A-204\",\"teacher\":\"Dr.X\"}]}. 24hr time. null for missing." },
              { inline_data: { mime_type: file.type || "image/jpeg", data: base64 } }
            ]
          }],
          generationConfig: { responseMimeType: "application/json" }
        }),
      }
    );

    const result = await res.json();
    console.log("GEMINI:", JSON.stringify(result).slice(0, 300));

    const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return NextResponse.json({ error: "AI returned no text", raw: result }, { status: 500 });
    }

    const parsed = JSON.parse(text);
    return NextResponse.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}   
