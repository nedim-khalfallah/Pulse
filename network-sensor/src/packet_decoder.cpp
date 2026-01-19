#include "packet_decoder.h"
#include <sstream>
#include <winsock2.h>

namespace vetraguard {

DecodedPacket PacketDecoder::Decode(const uint8_t *data, uint32_t length,
                                    uint64_t timestamp_ms) {
  DecodedPacket packet;
  packet.valid = false;
  packet.timestamp_ms = timestamp_ms;

  const uint8_t *ptr = data;
  uint32_t remaining = length;

  // Decode layers
  if (!DecodeEthernet(ptr, remaining, packet))
    return packet;
  if (!DecodeIpv4(ptr, remaining, packet))
    return packet;

  if (packet.ipv4.protocol == 6) { // TCP
    if (!DecodeTcp(ptr, remaining, packet))
      return packet;
  } else if (packet.ipv4.protocol == 17) { // UDP
    if (!DecodeUdp(ptr, remaining, packet))
      return packet;
  }

  // Store payload
  if (remaining > 0) {
    packet.payload.assign(ptr, ptr + remaining);
  }

  packet.valid = true;
  return packet;
}

bool PacketDecoder::DecodeEthernet(const uint8_t *&data, uint32_t &remaining,
                                   DecodedPacket &packet) {
  if (remaining < 14)
    return false;

  EthernetHeader &eth = packet.ethernet;
  memcpy(eth.dest_mac, data, 6);
  memcpy(eth.src_mac, data + 6, 6);
  eth.ether_type = ntohs(*reinterpret_cast<const uint16_t *>(data + 12));

  packet.has_ethernet = true;
  data += 14;
  remaining -= 14;

  return eth.ether_type == 0x0800; // IPv4
}

bool PacketDecoder::DecodeIpv4(const uint8_t *&data, uint32_t &remaining,
                               DecodedPacket &packet) {
  if (remaining < 20)
    return false;

  Ipv4Header &ip = packet.ipv4;
  ip.version_ihl = data[0];
  ip.tos = data[1];
  ip.total_length = ntohs(*reinterpret_cast<const uint16_t *>(data + 2));
  ip.identification = ntohs(*reinterpret_cast<const uint16_t *>(data + 4));
  ip.flags_fragment = ntohs(*reinterpret_cast<const uint16_t *>(data + 6));
  ip.ttl = data[8];
  ip.protocol = data[9];
  ip.checksum = ntohs(*reinterpret_cast<const uint16_t *>(data + 10));
  ip.src_ip = ntohl(*reinterpret_cast<const uint32_t *>(data + 12));
  ip.dst_ip = ntohl(*reinterpret_cast<const uint32_t *>(data + 16));

  packet.has_ipv4 = true;

  uint8_t ihl = (ip.version_ihl & 0x0F) * 4;
  data += ihl;
  remaining -= ihl;

  return true;
}

bool PacketDecoder::DecodeTcp(const uint8_t *&data, uint32_t &remaining,
                              DecodedPacket &packet) {
  if (remaining < 20)
    return false;

  TcpHeader &tcp = packet.tcp;
  tcp.src_port = ntohs(*reinterpret_cast<const uint16_t *>(data));
  tcp.dst_port = ntohs(*reinterpret_cast<const uint16_t *>(data + 2));
  tcp.seq_number = ntohl(*reinterpret_cast<const uint32_t *>(data + 4));
  tcp.ack_number = ntohl(*reinterpret_cast<const uint32_t *>(data + 8));
  tcp.data_offset_flags = data[12];
  tcp.flags = data[13];
  tcp.window_size = ntohs(*reinterpret_cast<const uint16_t *>(data + 14));
  tcp.checksum = ntohs(*reinterpret_cast<const uint16_t *>(data + 16));
  tcp.urgent_pointer = ntohs(*reinterpret_cast<const uint16_t *>(data + 18));

  packet.has_tcp = true;

  uint8_t offset = (tcp.data_offset_flags >> 4) * 4;
  data += offset;
  remaining -= offset;

  return true;
}

bool PacketDecoder::DecodeUdp(const uint8_t *&data, uint32_t &remaining,
                              DecodedPacket &packet) {
  if (remaining < 8)
    return false;

  UdpHeader &udp = packet.udp;
  udp.src_port = ntohs(*reinterpret_cast<const uint16_t *>(data));
  udp.dst_port = ntohs(*reinterpret_cast<const uint16_t *>(data + 2));
  udp.length = ntohs(*reinterpret_cast<const uint16_t *>(data + 4));
  udp.checksum = ntohs(*reinterpret_cast<const uint16_t *>(data + 6));

  packet.has_udp = true;

  data += 8;
  remaining -= 8;

  return true;
}

std::string PacketDecoder::IpToString(uint32_t ip) {
  std::ostringstream oss;
  oss << ((ip >> 24) & 0xFF) << "." << ((ip >> 16) & 0xFF) << "."
      << ((ip >> 8) & 0xFF) << "." << (ip & 0xFF);
  return oss.str();
}

std::string PacketDecoder::MacToString(const uint8_t *mac) {
  char buffer[18];
  snprintf(buffer, sizeof(buffer), "%02X:%02X:%02X:%02X:%02X:%02X", mac[0],
           mac[1], mac[2], mac[3], mac[4], mac[5]);
  return std::string(buffer);
}

std::string PacketDecoder::TcpFlagsToString(uint8_t flags) {
  std::string result;
  if (flags & 0x01)
    result += "FIN ";
  if (flags & 0x02)
    result += "SYN ";
  if (flags & 0x04)
    result += "RST ";
  if (flags & 0x08)
    result += "PSH ";
  if (flags & 0x10)
    result += "ACK ";
  if (flags & 0x20)
    result += "URG ";
  if (!result.empty())
    result.pop_back();
  return result;
}

} // namespace vetraguard
