# syntax=docker/dockerfile:1
# A SiLK analysis host reachable over SSH, for FlowBAT's SSH-mode test
# (apps/server/test/ssh.test.ts). Built by setup.sh with build contexts:
#   support  = <repo>/support          (Track C's silk-build.sh)
#   silksrc  = ~/src/silk-src          (official tarballs, mounted read-only)
#   data     = /data                   (sample SiLK repository)
FROM ubuntu:26.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      openssh-server ca-certificates sudo && rm -rf /var/lib/apt/lists/*
RUN --mount=type=bind,from=support,target=/support \
    --mount=type=bind,from=silksrc,target=/silk-src \
    bash /support/silk-build.sh --analysis-only --src-dir /silk-src --skip-geoip
COPY --from=data / /data/
RUN useradd -m -s /bin/bash silk && mkdir -p /home/silk/.ssh /tmp/flowbat-b /run/sshd \
 && chown -R silk:silk /home/silk/.ssh /tmp/flowbat-b && chmod 700 /home/silk/.ssh \
 && sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
# authorized_keys is mounted read-only at run time (setup.sh); copy it with the right owner.
CMD ["/bin/sh", "-c", "install -o silk -g silk -m 600 /authorized_keys /home/silk/.ssh/authorized_keys && mkdir -p /tmp/flowbat-b && chown silk:silk /tmp/flowbat-b && exec /usr/sbin/sshd -D -e"]
