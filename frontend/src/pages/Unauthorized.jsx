
import { useTranslation } from 'react-i18next';const Unauthorized = () => {
  const { t } = useTranslation();
  return (
    <div style={{ padding: 40 }}>
      <h1>{t("ui.unauthorized.title")}</h1>
      <p>{t("ui.unauthorized.bu_yerga_kirishga_haqqingiz_yoq")}</p>
    </div>
  );
};

export default Unauthorized;
