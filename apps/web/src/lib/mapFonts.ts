/** Harita etiketleri tuvale çizilir: yazı tipi Türkçe harfleriyle önceden inmiş olmalı */
export const mapFonts = () => Promise.all(['400 14px Barlow', '600 14px Barlow', '600 14px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'AaĞğİıŞş'))).catch(() => []);
