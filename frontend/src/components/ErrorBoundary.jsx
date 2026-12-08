import React from 'react';
import i18n from '../i18n';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught', error, info);
  }

  render() {
    if (this.state.hasError) {
      return <div style={{ padding: 40 }}>{i18n.t("ui.errorBoundary.title")}</div>;
    }
    return this.props.children;
  }
}
