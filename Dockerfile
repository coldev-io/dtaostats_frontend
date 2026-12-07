FROM python:3.11.14-slim-bookworm
WORKDIR /app
COPY server.py /app/server.py
COPY public /app/public
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/', timeout=2)"]
CMD ["python", "server.py", "--host", "0.0.0.0"]
