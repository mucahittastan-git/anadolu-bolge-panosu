const nf = new Intl.NumberFormat('tr-TR');
export const fmt = (n: number) => nf.format(Math.round(n));
export const fmt1 = (n: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(n);
export const relTime = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return new Date(iso).toLocaleDateString('tr-TR');
};
export const PALETTE = ['#ff6000', '#562898', '#00a862', '#0b7bd6', '#e0533d', '#e9b824', '#35b8b0', '#e46fa5', '#8b7fd6', '#b89b5e', '#7048e8', '#f08a4b'];
