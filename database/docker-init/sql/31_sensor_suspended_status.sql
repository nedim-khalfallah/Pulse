-- Migration 031: Add suspended status to sensor_status enum if not exists
ALTER TYPE sensor_status ADD VALUE IF NOT EXISTS 'suspended';
