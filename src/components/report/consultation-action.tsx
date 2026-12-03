type ConsultationActionProps = {
  /** Owner-configured URL already validated by the server. */
  url?: string;
  className: string;
  disabledClassName: string;
};

export function ConsultationAction({ url, className, disabledClassName }: ConsultationActionProps) {
  return url ? (
    <a className={className} href={url} target="_blank" rel="noopener noreferrer">
      Book a VERCUNO consultation
    </a>
  ) : (
    <button className={`${className} ${disabledClassName}`} type="button" disabled>
      Book a VERCUNO consultation
    </button>
  );
}
