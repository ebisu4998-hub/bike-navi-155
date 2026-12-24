export const metadata = {
  title: "Bike Navi 155",
  description: "NMAX 155（軽二輪・155cc対応）向けの関東バイクナビ",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BikeNavi",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
