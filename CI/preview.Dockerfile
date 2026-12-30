FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 libreoffice-writer libreoffice-impress fonts-liberation2 fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY CI/preview.py /opt/preview.py
ENV HOME=/tmp
USER 65534:65534
CMD ["python3", "/opt/preview.py"]
