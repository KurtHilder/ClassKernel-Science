import { describe, expect, it } from "vitest";
import { crc32 } from "../png";
import { documentXml, makeDocx, xmlText, zipStore } from "./docx";

/** Read a stored zip back: each file's name and bytes, checking its CRC. */
function unzip(zip: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const localName = view.getUint16(local + 26, true);
    const extra = view.getUint16(local + 28, true);
    const bytes = zip.subarray(local + 30 + localName + extra, local + 30 + localName + extra + size);
    expect(crc32(bytes)).toBe(crc);
    out.set(name, bytes);
    at += 46 + nameLen;
  }
  return out;
}

describe("the zip", () => {
  it("stores each file so it reads back exactly", () => {
    const enc = new TextEncoder();
    const zip = zipStore([
      { name: "a.txt", bytes: enc.encode("hello") },
      { name: "folder/b.xml", bytes: enc.encode("<x>ΔH = −90</x>") },
    ], new Date(2026, 11, 18, 9, 30));
    const files = unzip(zip);
    expect([...files.keys()]).toEqual(["a.txt", "folder/b.xml"]);
    expect(new TextDecoder().decode(files.get("folder/b.xml"))).toBe("<x>ΔH = −90</x>");
  });

  it("uses the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("the Word document", () => {
  it("holds the parts Word needs", () => {
    const files = unzip(makeDocx([{ kind: "para", text: "Hello" }], "Test", new Date(2026, 0, 1)));
    expect([...files.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "docProps/core.xml", "word/document.xml", "word/styles.xml", "word/_rels/document.xml.rels"]);
    expect(new TextDecoder().decode(files.get("word/document.xml"))).toContain("Hello");
  });

  it("escapes text, and raises and lowers scripts", () => {
    expect(xmlText(`a < b & "c" > d`)).toBe("a &lt; b &amp; &quot;c&quot; &gt; d");
    const xml = documentXml([{ kind: "para", text: "CO_2 at 10^{-3} & more" }]);
    expect(xml).toContain('<w:vertAlign w:val="subscript"/></w:rPr><w:t xml:space="preserve">2</w:t>');
    expect(xml).toContain('<w:vertAlign w:val="superscript"/></w:rPr><w:t xml:space="preserve">-3</w:t>');
    expect(xml).toContain("&amp; more");
  });

  it("sets a sub-question's number and marks on tabs, with a hanging indent", () => {
    const xml = documentXml([{ kind: "para", text: "Calculate.", number: "3.1", marks: "(3)" }]);
    expect(xml).toContain('<w:ind w:left="851" w:hanging="851"/>');
    expect(xml).toContain('<w:tab w:val="right" w:pos="9638"/>');
    expect(xml.indexOf("3.1")).toBeLessThan(xml.indexOf("Calculate."));
    expect(xml.indexOf("Calculate.")).toBeLessThan(xml.indexOf("(3)"));
  });

  it("writes headings, page breaks and tables", () => {
    const xml = documentXml([{ kind: "heading", level: 1, text: "Version A" }, { kind: "pagebreak" }, { kind: "table", rows: [["Version", "m"], ["A", "4"]] }]);
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(xml).toContain('<w:br w:type="page"/>');
    expect(xml.match(/<w:tr>/g)).toHaveLength(2);
    expect(xml).toContain("<w:tblHeader/>");
  });

  it("is well formed: every tag it opens, it closes", () => {
    const xml = documentXml([{ kind: "heading", level: 2, text: "x" }, { kind: "para", text: "a_1", number: "1.1", marks: "(2)", bold: true }, { kind: "table", rows: [["a", "b"], ["c"]] }]);
    const stack: string[] = [];
    for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
      if (m[0].startsWith("<?")) continue;
      if (m[3]) continue;
      if (m[1]) expect(stack.pop()).toBe(m[2]);
      else stack.push(m[2]);
    }
    expect(stack).toEqual([]);
  });
});
