# The tool image the infra repos build in their "image" job, after pull-base-images.sh.
FROM python:3.13-slim
RUN pip install --no-cache-dir awscli
COPY scripts/ /opt/infra/scripts/
ENTRYPOINT ["bash"]
