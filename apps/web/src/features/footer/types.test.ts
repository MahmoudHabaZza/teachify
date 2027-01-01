import { describe, expect, it } from "vitest";
import { DEFAULT_FOOTER, mergeFooterSettings } from "./types";

describe("mergeFooterSettings", () => {
  it("renders tenant-saved copy verbatim for geomatics tenants", () => {
    const saved = {
      aboutText: "نبذة مخصصة لشركة جيو توب",
      tagline: "شعار مخصص",
      contact: {
        phone: "+201105582880",
        email: "info@geo-top-group.com",
        hours: "السبت - الخميس",
        whatsapp: "201105582880",
      },
      socials: {
        facebook: "https://www.facebook.com/profile.php?id=61560270966670",
        youtube: "https://www.youtube.com/@geotopgroup",
        instagram: "https://www.instagram.com/geotopgroup/",
        whatsapp: "https://wa.me/201105582880",
      },
      groups: [
        {
          heading: "روابط سريعة",
          links: [{ label: "الرئيسية", href: "/" }],
        },
      ],
    };

    expect(mergeFooterSettings(saved, true)).toEqual(saved);
  });

  it("does not inject the developer WhatsApp when tenant cleared socials", () => {
    const merged = mergeFooterSettings(
      {
        socials: { facebook: "", youtube: "", instagram: "", whatsapp: "" },
        contact: { phone: "", email: "", hours: "", whatsapp: "" },
      },
      true,
    );

    expect(merged.socials.whatsapp).toBe("");
    expect(merged.contact.whatsapp).toBe("");
  });

  it("adapts untouched defaults for geomatics tenants", () => {
    expect(mergeFooterSettings(null, true).aboutText).not.toBe(DEFAULT_FOOTER.aboutText);
    expect(mergeFooterSettings(null, false).aboutText).toBe(DEFAULT_FOOTER.aboutText);
  });
});
